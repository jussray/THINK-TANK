const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function loadContracts() {
  const context = vm.createContext({ console });
  context.globalThis = context;
  vm.runInContext(fs.readFileSync('app/contracts/runtime-contracts.js', 'utf8'), context, {
    filename: 'app/contracts/runtime-contracts.js'
  });
  return context.ThinkTankContracts;
}

test('IdeaRecordV1 normalizes legacy V0 records without inventing content', () => {
  const { normalizeIdeaRecordV1 } = loadContracts();
  const legacy = {
    id: 'idea-legacy',
    idea: 'Legacy idea',
    status: 'interviewing',
    createdAt: null,
    updatedAt: null,
    answers: [],
    modules: {},
    scorecard: null,
    critique: '',
    pattern: '',
    versions: []
  };

  const normalized = normalizeIdeaRecordV1(legacy);
  assert.equal(normalized.schemaVersion, 'IdeaRecordV1');
  assert.equal(normalized.id, legacy.id);
  assert.equal(normalized.idea, legacy.idea);
  assert.equal(JSON.stringify(normalized.answers), '[]');
});

test('IdeaRecordV1 refuses malformed persisted state', () => {
  const { normalizeIdeaRecordV1, ContractValidationError } = loadContracts();
  assert.throws(
    () => normalizeIdeaRecordV1({ id: 'x', idea: '', status: 'complete', answers: [], versions: [] }),
    ContractValidationError
  );
});

test('inert V1 receipt contracts validate shape without creating product behavior', () => {
  const {
    validateAgentResultV1,
    validateEvidenceReceiptV1,
    validateScoreReceiptV1,
    validateValidationTaskV1
  } = loadContracts();

  assert.doesNotThrow(() => validateAgentResultV1({
    schemaVersion: 'AgentResultV1',
    id: 'agent-1', recordId: 'idea-1', recordVersionId: 'version-1',
    status: 'complete', providerCapability: 'structured-analysis',
    inputFingerprint: 'input:abc', outputFingerprint: 'output:def',
    startedAt: '2026-09-20T12:00:00.000Z', completedAt: '2026-09-20T12:00:01.000Z'
  }));

  assert.doesNotThrow(() => validateEvidenceReceiptV1({
    schemaVersion: 'EvidenceReceiptV1',
    id: 'evidence-1', recordId: 'idea-1', recordVersionId: 'version-1',
    sourceType: 'web', sourceUrl: 'https://example.com', excerpt: 'Bounded observation',
    claim: 'Example claim', claimPolarity: 'contextual', createdAt: '2026-09-20T12:00:00.000Z'
  }));

  assert.doesNotThrow(() => validateScoreReceiptV1({
    schemaVersion: 'ScoreReceiptV1', id: 'score-1', kind: 'founder',
    recordId: 'idea-1', recordVersionId: 'version-1', engineVersion: 'v0.1.0', rubricVersion: 'v0',
    status: 'computed', totalScore: 7, evidenceReceiptIds: [], agentResultIds: [],
    inputsFingerprint: 'input:abc', createdAt: '2026-09-20T12:00:00.000Z'
  }));

  assert.doesNotThrow(() => validateValidationTaskV1({
    schemaVersion: 'ValidationTaskV1', id: 'task-1', recordId: 'idea-1', kind: 'agent_proposal',
    hypothesis: 'People will value this.', question: 'What would prove or disprove it?', openMethod: 'Customer interviews'
  }));
});

test('validation plans are version-bound, portable and never verified evidence', () => {
  const { normalizeIdeaRecordV1, ContractValidationError } = loadContracts();
  const scorecard={market:5,differentiation:5,timing:5,total:5};
  const record={schemaVersion:'IdeaRecordV1',id:'idea-1',idea:'Example',status:'complete',answers:[],versions:[
    {schemaVersion:'IdeaVersionV1',version:1,createdAt:null,idea:'Example',scorecard,modules:{}}
  ],validationPlans:[{version:1,milestones:[true,false,false,false],evidence:[{category:'demand',note:'Founder-reported interview',createdAt:'2026-12-01T00:00:00Z',verified:true}]}]};
  const saved=normalizeIdeaRecordV1(record);
  assert.equal(saved.validationPlans[0].milestones[0],true);
  assert.equal(saved.validationPlans[0].evidence[0].note,'Founder-reported interview');
  assert.equal(Object.hasOwn(saved.validationPlans[0].evidence[0],'verified'),false);
  assert.equal(normalizeIdeaRecordV1(JSON.parse(JSON.stringify(saved))).validationPlans[0].version,1);
  assert.throws(()=>normalizeIdeaRecordV1({...record,validationPlans:[{...record.validationPlans[0],version:2}]}),ContractValidationError);
  assert.throws(()=>normalizeIdeaRecordV1({...record,validationPlans:[{...record.validationPlans[0],milestones:[1,false,false,false]}]}),ContractValidationError);
  assert.throws(()=>normalizeIdeaRecordV1({...record,validationPlans:[record.validationPlans[0],record.validationPlans[0]]}),ContractValidationError);
});


test('score receipt references must be unique bounded identifiers', () => {
  const { validateScoreReceiptV1, ContractValidationError } = loadContracts();
  const receipt = {
    schemaVersion: 'ScoreReceiptV1', id: 'score-1', kind: 'founder',
    recordId: 'idea-1', recordVersionId: 'version-1', engineVersion: 'v0.1.0', rubricVersion: 'v0',
    status: 'computed', totalScore: 7, evidenceReceiptIds: ['evidence-1'], agentResultIds: ['agent-1'],
    inputsFingerprint: 'input:abc', createdAt: '2026-12-02T00:00:00.000Z'
  };
  assert.doesNotThrow(() => validateScoreReceiptV1(receipt));
  for (const field of ['evidenceReceiptIds', 'agentResultIds']) {
    for (const refs of [[null], [{}], [1], [''], [' '], [' id'], ['x'.repeat(201)], ['id', 'id']]) {
      assert.throws(() => validateScoreReceiptV1({ ...receipt, [field]: refs }), ContractValidationError);
    }
  }
});
