const { test, expect } = require('@playwright/test');
const { seedCorruptIdeaRecord } = require('./stores/local-storage-test-fixture');

const DEFAULT_IDEA = 'A subscription service that helps solo founders pressure-test startup ideas before building.';
const DEFAULT_ANSWERS = [
  'Solo founders paying from their own budget because they need sharper decisions before spending scarce build money.',
  'They currently use notes, friends, generic chatbots, founder communities, or simply start building without a structured challenge.',
  'They would switch this month if one guided interview turns a vague idea into a clear go, revise, or stop decision in under an hour.',
  'The defensibility starts with a durable history of interviews, evidence, pivots, and scoring patterns that compounds around the founder.'
];

async function startInterview(page, idea = DEFAULT_IDEA) {
  await page.goto('/');
  await page.getByTestId('idea-input').fill(idea);
  await page.getByTestId('start-interview').click();
}

async function answerInterview(page, answers = DEFAULT_ANSWERS) {
  for (const answer of answers) {
    await page.getByTestId('answer-input').fill(answer);
    await page.getByTestId('submit-answer').click();
  }
}

async function completeInterview(page, idea = DEFAULT_IDEA, answers = DEFAULT_ANSWERS) {
  await startInterview(page, idea);
  await answerInterview(page, answers);
}

async function downloadRecord(page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-record').click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

test('founder can complete an interview and persist an Idea Record', async ({ page }) => {
  await completeInterview(page);

  await expect(page.getByText('CRITIC', { exact: true })).toBeVisible();
  await expect(page.getByText('SCORECARD', { exact: true })).toBeVisible();
  await expect(page.getByText('SYNTHESIZER', { exact: true })).toBeVisible();
  await expect(page.getByText('MATCHMAKER', { exact: true })).toBeVisible();
  await expect(page.getByTestId('scorecard')).toContainText('Overall');
  await expect(page.getByTestId('versions')).toContainText('v1');

  await page.reload();
  await expect(page.getByTestId('idea-record')).toContainText('subscription service');
  await expect(page.getByTestId('versions')).toContainText('v1');
  await expect(page.getByTestId('truth-boundary')).toContainText('not external market validation');
});

test('interrupted interview resumes after reload from the next unanswered question', async ({ page }) => {
  await startInterview(page);
  await answerInterview(page, DEFAULT_ANSWERS.slice(0, 2));
  await expect(page.locator('#sessionState')).toHaveText('QUESTION 3/4');

  await page.reload();

  await expect(page.locator('#sessionState')).toHaveText('QUESTION 3/4');
  await expect(page.getByTestId('transcript')).toContainText(DEFAULT_ANSWERS[0]);
  await expect(page.getByTestId('transcript')).toContainText(DEFAULT_ANSWERS[1]);
  await answerInterview(page, DEFAULT_ANSWERS.slice(2));
  await expect(page.getByTestId('scorecard')).toContainText('Overall');
  await expect(page.getByTestId('versions')).toContainText('v1');
});

test('founder can export and restore a portable V1 Idea Record', async ({ page }) => {
  await completeInterview(page);
  const payload = await downloadRecord(page);

  expect(payload.format).toBe('think-tank-export-v1');
  expect(payload.record.schemaVersion).toBe('IdeaRecordV1');
  expect(payload.record.idea).toContain('subscription service');
  expect(payload.record.versions).toHaveLength(1);
  expect(payload.record.versions[0].schemaVersion).toBe('IdeaVersionV1');

  await page.getByTestId('new-idea').click();
  await expect(page.getByTestId('idea-record')).toContainText('subscription service');
  await page.getByTestId('confirm-new-idea').click();
  await expect(page.getByTestId('idea-record')).toContainText('No active record');

  await page.getByTestId('import-record').setInputFiles({
    name: 'idea-record.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload))
  });

  await expect(page.getByTestId('portability-status')).toContainText('Imported Idea Record');
  await expect(page.getByTestId('idea-record')).toContainText('subscription service');
  await expect(page.getByTestId('versions')).toContainText('v1');
});

test('in-progress portable record resumes after import', async ({ page }) => {
  await startInterview(page);
  await answerInterview(page, DEFAULT_ANSWERS.slice(0, 2));
  const payload = await downloadRecord(page);

  await page.getByTestId('new-idea').click();
  await page.getByTestId('confirm-new-idea').click();
  await page.getByTestId('import-record').setInputFiles({
    name: 'in-progress.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload))
  });

  await expect(page.getByTestId('portability-status')).toContainText('Imported and resumed Idea Record');
  await expect(page.locator('#sessionState')).toHaveText('QUESTION 3/4');
  await answerInterview(page, DEFAULT_ANSWERS.slice(2));
  await expect(page.getByTestId('versions')).toContainText('v1');
});

test('new idea from Start preserves the previous idea as an independent record', async ({ page }) => {
  await completeInterview(page, 'First idea kept separate from the second idea');
  const first = await downloadRecord(page);
  await page.reload(); // show the Start panel again after a completed interview

  await page.getByTestId('idea-input').fill('Second independent idea about a different user need');
  await page.getByTestId('start-interview').click();
  const second = await downloadRecord(page);

  expect(second.record.id).not.toBe(first.record.id);
  expect(second.record.versions).toHaveLength(0);
  await expect(page.locator('#hubList')).toContainText('First idea kept separate');
  await expect(page.locator('#hubList')).toContainText('Second independent idea');

  await page.reload();
  await expect(page.locator('#hubList')).toContainText('First idea kept separate');
  await page.locator('#hubList').getByRole('button', { name: 'Open idea' }).first().click();
  await expect(page.getByTestId('idea-record')).toContainText('First idea kept separate');
  const restored = await downloadRecord(page);
  expect(restored.record.id).toBe(first.record.id);
  expect(restored.record.versions).toHaveLength(1);
});

test('restarting an incomplete interview with the same idea resumes answers without clearing them', async ({ page }) => {
  await startInterview(page);
  await answerInterview(page, DEFAULT_ANSWERS.slice(0, 2));
  const before = await downloadRecord(page);
  await page.reload();
  // The protected resume branch is also called directly: the input stays
  // hidden during an active interview and must never reset existing answers.
  await page.evaluate(async (idea) => { document.getElementById('ideaInput').value = idea; await start(); }, DEFAULT_IDEA);

  await expect(page.locator('#sessionState')).toHaveText('QUESTION 3/4');
  const after = await downloadRecord(page);
  expect(after.record.id).toBe(before.record.id);
  expect(after.record.answers).toEqual(before.record.answers);
});

test('pivot preserves Idea Record identity and adds a new version', async ({ page }) => {
  await completeInterview(page);
  const first = await downloadRecord(page);
  const originalId = first.record.id;

  await page.reload();
  // An ordinary new idea is independent. Pivoting is always a deliberate action.
  await page.getByRole('button', { name: "I'm considering a pivot" }).click();
  const pivotIdea = 'A focused founder interview tool for validating one painful startup assumption at a time.';
  await page.getByTestId('idea-input').fill(pivotIdea);
  await page.getByTestId('start-interview').click();
  await answerInterview(page, DEFAULT_ANSWERS);

  const second = await downloadRecord(page);
  expect(second.record.id).toBe(originalId);
  expect(second.record.versions).toHaveLength(2);
  expect(second.record.versions[0].idea).toBe(DEFAULT_IDEA);
  expect(second.record.versions[1].idea).toBe(pivotIdea);
});

test('browser loads truthful local capability policy and future features fail closed', async ({ page }) => {
  await page.goto('/');
  const capabilities = await page.evaluate(async () => {
    const policy = new ThinkTankPolicy.LocalCapabilityPolicy();
    return policy.capabilitiesFor({ kind: 'local-founder' });
  });

  expect(capabilities['idea.read']).toBe(true);
  expect(capabilities['idea.edit']).toBe(true);
  expect(capabilities['analysis.run']).toBe(true);
  expect(capabilities['record.export']).toBe(true);
  expect(capabilities['record.import']).toBe(true);
  expect(capabilities['research.run']).toBe(false);
  expect(capabilities['agent.run']).toBe(false);
  expect(capabilities['member.invite']).toBe(false);
  expect(capabilities['billing.manage']).toBe(false);
  expect(capabilities['decision.approve']).toBe(false);
});

test('import refuses unknown data instead of treating it as product state', async ({ page }) => {
  await page.goto('/');

  await page.getByTestId('import-record').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'not-think-tank', record: { idea: '<img src=x>' } }))
  });

  await expect(page.getByTestId('portability-status')).toContainText('Import refused');
  await expect(page.getByTestId('idea-record')).toContainText('No active record');
});

test('import refuses malformed IdeaRecordV1 even when the export format is known', async ({ page }) => {
  await page.goto('/');

  await page.getByTestId('import-record').setInputFiles({
    name: 'malformed-record.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      format: 'think-tank-export-v1',
      record: {
        schemaVersion: 'IdeaRecordV1',
        id: 'bad-record',
        idea: '',
        status: 'complete',
        answers: [],
        versions: []
      }
    }))
  });

  await expect(page.getByTestId('portability-status')).toContainText('Import refused');
  await expect(page.getByTestId('idea-record')).toContainText('No active record');
});

test('corrupt stored state is surfaced and never rendered as canonical product state', async ({ page }) => {
  await page.goto('/');
  await seedCorruptIdeaRecord(page);
  await page.reload();

  await expect(page.getByTestId('portability-status')).toContainText('Stored Idea Record refused');
  await expect(page.getByTestId('idea-record')).toContainText('No active record');
});

test('mobile interview surface has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(overflow).toBe(false);
  await expect(page.getByTestId('idea-input')).toBeVisible();
  await expect(page.getByTestId('export-record')).toBeVisible();
});

test('import refuses oversized files before parsing them', async ({ page }) => {
  await page.goto('/');

  await page.getByTestId('import-record').setInputFiles({
    name: 'too-large.json',
    mimeType: 'application/json',
    buffer: Buffer.alloc(1_000_001, 32)
  });

  await expect(page.getByTestId('portability-status')).toContainText('File is too large');
  await expect(page.getByTestId('idea-record')).toContainText('No active record');
});

test('a structurally valid import carrying a hostile capabilities table cannot enable a disabled capability', async ({ page }) => {
  await page.goto('/');

  const now = new Date().toISOString();
  await page.getByTestId('import-record').setInputFiles({
    name: 'hostile-capabilities.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      format: 'think-tank-export-v1',
      record: {
        schemaVersion: 'IdeaRecordV1',
        id: 'hostile-1',
        idea: 'a structurally valid idea',
        status: 'interviewing',
        createdAt: now,
        updatedAt: now,
        answers: [],
        modules: {},
        scorecard: null,
        critique: '',
        pattern: '',
        versions: [],
        // Not part of IdeaRecordV1. Must never reach canonical state.
        capabilities: { 'agent.run': true, 'billing.manage': true, 'decision.approve': true }
      }
    }))
  });

  // The record itself is valid, so the import is accepted...
  await expect(page.getByTestId('idea-record')).toContainText('a structurally valid idea');

  // ...but the smuggled capabilities table must not survive, and the live policy
  // must still report every V0-disabled capability as false.
  const outcome = await page.evaluate(() => {
    const raw = localStorage.getItem('think-tank.idea-record.v0');
    const stored = raw ? JSON.parse(raw) : null;
    return {
      smuggledKeySurvived: Boolean(stored && Object.prototype.hasOwnProperty.call(stored, 'capabilities')),
      canBill: globalThis.ThinkTankPolicy.can(stored, 'billing.manage'),
      canAgent: globalThis.ThinkTankPolicy.can(stored, 'agent.run')
    };
  });

  expect(outcome.smuggledKeySurvived).toBe(false);
  expect(outcome.canBill).toBe(false);
  expect(outcome.canAgent).toBe(false);
});

test('a recovered four-answer interview can finish exactly once without adding an answer', async ({ page }) => {
  await startInterview(page);
  await answerInterview(page, DEFAULT_ANSWERS.slice(0, 3));
  const payload = await downloadRecord(page);
  payload.record.answers.push({
    question: 'What would make this hard to copy if it starts working?',
    answer: DEFAULT_ANSWERS[3],
    createdAt: new Date().toISOString()
  });
  await page.getByTestId('import-record').setInputFiles({
    name: 'interrupted-final-answer.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(payload))
  });
  await expect(page.locator('#sessionState')).toHaveText('REVIEW REQUIRED');
  await page.reload();
  await expect(page.locator('#sessionState')).toHaveText('REVIEW REQUIRED');
  await expect(page.getByTestId('answer-input')).toBeDisabled();
  await expect(page.getByTestId('submit-answer')).toHaveText('Finish assessment');
  await page.evaluate(async () => { await Promise.all([answer(), answer()]); });
  await expect(page.locator('#sessionState')).toHaveText('COMPLETE');
  const completed = await downloadRecord(page);
  expect(completed.record.id).toBe(payload.record.id);
  expect(completed.record.answers).toEqual(payload.record.answers);
  expect(completed.record.versions).toHaveLength(1);
  await page.reload();
  const restored = await downloadRecord(page);
  expect(restored.record.versions).toHaveLength(1);
});

test('concurrent answer submissions record only one answer', async ({ page }) => {
  await startInterview(page);
  await page.getByTestId('answer-input').fill(DEFAULT_ANSWERS[0]);
  await page.evaluate(async () => { await Promise.all([answer(), answer()]); });
  await expect(page.locator('#sessionState')).toHaveText('QUESTION 2/4');
  const payload = await downloadRecord(page);
  expect(payload.record.answers).toHaveLength(1);
  expect(payload.record.answers[0].answer).toBe(DEFAULT_ANSWERS[0]);
});

test('milestones and reported evidence persist across reload and export without changing heuristic score',async({page})=>{
  await completeInterview(page);
  const score=await page.locator('#resultScore').textContent();
  const first=page.getByRole('checkbox',{name:'Validate the market opportunity'});
  await first.check();
  await expect(first).toBeChecked();
  await page.locator('#evidenceCategory').selectOption('demand');
  await page.locator('#evidenceNote').fill('Two founder-reported interviews; independently unverified.');
  await page.getByRole('button',{name:'Add evidence note'}).click();
  await expect(page.locator('#evidenceCoverage')).toContainText('1 of 4');
  await expect(page.locator('#resultScore')).toHaveText(score);
  await page.reload();
  await expect(first).toBeChecked();
  await expect(page.locator('#evidenceList')).toContainText('Two founder-reported interviews');
  const payload=await downloadRecord(page);
  expect(payload.record.validationPlans[0].milestones[0]).toBe(true);
  expect(payload.record.validationPlans[0].version).toBe(1);
  expect(payload.record.validationPlans[0].evidence[0].category).toBe('demand');
});

test('Back revises an earlier answer and preserves the later draft',async({page})=>{
  await startInterview(page);
  await answerInterview(page,DEFAULT_ANSWERS.slice(0,2));
  await page.getByTestId('answer-input').fill(DEFAULT_ANSWERS[2]);
  await page.locator('#backBtn').click();
  await expect(page.locator('#sessionState')).toHaveText('QUESTION 2/4');
  await expect(page.getByTestId('answer-input')).toHaveValue(DEFAULT_ANSWERS[1]);
  await page.getByTestId('answer-input').fill('Revised alternative with more specific customer details.');
  await page.getByTestId('submit-answer').click();
  await expect(page.locator('#sessionState')).toHaveText('QUESTION 3/4');
  await expect(page.getByTestId('answer-input')).toHaveValue(DEFAULT_ANSWERS[2]);
  await page.getByTestId('submit-answer').click();
  await answerInterview(page,DEFAULT_ANSWERS.slice(3));
  const result=await downloadRecord(page);
  expect(result.record.answers).toHaveLength(4);
  expect(result.record.answers[1].answer).toContain('Revised alternative');
  expect(result.record.answers[2].answer).toBe(DEFAULT_ANSWERS[2]);
  expect(result.record.versions).toHaveLength(1);
});


for (const viewport of [{width:1440,height:900},{width:390,height:844}]) {
  test(`start navigation prioritizes the actual interview and keeps role guidance reachable (${viewport.width})`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    const first = page.locator('.board-row').first();
    await expect(first.locator(':scope > article')).toHaveCount(2);
    await expect(first.locator('#start')).toBeVisible();
    await expect(first.locator('#interview')).toBeVisible();
    await expect(page.locator('#roles .rolecard')).toHaveCount(4);
    await expect(page.locator('#roles')).not.toHaveJSProperty('hidden', true);
    const entry = viewport.width > 650 ? page.locator('.nav-action') : page.getByRole('link',{name:'Start Exploring'});
    await entry.click();
    await expect(page).toHaveURL(/#start$/);
    await expect(page.getByTestId('idea-input')).toBeEditable();
    await page.getByTestId('idea-input').fill('A safe synthetic idea for the focused interview.');
    await page.getByTestId('start-interview').click();
    await expect(page.getByTestId('answer-input')).toBeEditable();
    await page.getByTestId('answer-input').fill('A synthetic customer who wants a clear decision.');
    await page.getByTestId('submit-answer').click();
    await expect(page.locator('#sessionState')).toHaveText('QUESTION 2/4');
    await page.reload();
    await expect(page.locator('#sessionState')).toHaveText('QUESTION 2/4');
    await expect(page.getByTestId('transcript')).toContainText('A synthetic customer');
    await page.getByRole('link',{name:'See how it works'}).click();
    await expect(page).toHaveURL(/#roles$/);
    await expect(page.getByRole('heading',{name:'Four perspectives. One stronger idea.'})).toBeVisible();
  });
}
