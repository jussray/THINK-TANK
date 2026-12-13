const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fixture = ()=>{const b=[{name:"APP",type:"service",service:"think-tank",environment:"production"},{name:"PUBLIC_ORIGIN",type:"plain_text",text:"https://thinktank.jussco.company"},{name:"SUPABASE_URL",type:"plain_text",text:"https://example.supabase.co"},{name:"SUPABASE_PUBLISHABLE_KEY",type:"plain_text",text:"publishable-fixture-not-a-real-key"}];return {deployments:[{versions:[{version_id:"fixture-version",percentage:100}]}],settings:{bindings:b},version:{id:"fixture-version",resources:{bindings:b.map(x=>({...x})),script_runtime:{compatibility_date:"2026-10-16"}}}}};
async function inspect(value) {
  const { inspectFrontdoorVersion } = await import('../../scripts/frontdoor-version-contract.mjs');
  return inspectFrontdoorVersion(value);
}
test('matching complete active account configuration returns no binding values', async () => {
  const receipt = await inspect(extendedFixture());
  assert.deepEqual(receipt, {status:'configuration-consistent',activeVersion:'fixture-version',bindingCount:10});
});
test('settings present but active version missing account bindings fails closed with names only', async () => {
  const x = extendedFixture(); x.version.resources.bindings = x.version.resources.bindings.slice(0,1);
  await assert.rejects(
    () => inspect(x),
    error => {
      assert.match(error.message, /binding set drift/);
      assert.match(error.message, /current-only=.*PUBLIC_ORIGIN/);
      assert.match(error.message, /current-only=.*SUPABASE_URL/);
      assert.match(error.message, /current-only=.*AI_RATE_LIMIT/);
      assert.match(error.message, /current-only=.*FIRECRAWL_RESEARCH_BUDGET/);
      assert.match(error.message, /active-only=none/);
      assert.doesNotMatch(error.message, /example\.supabase\.co|publishable-fixture/);
      return true;
    },
  );
});
test('split deployments, incorrect APP, duplicate or changed bindings cannot certify', async () => {
  for (const mutate of [
    x=>x.deployments[0].versions[0].percentage=50,
    x=>x.settings.bindings[0].service='other-worker',
    x=>x.settings.bindings.push({...x.settings.bindings[0]}),
    x=>x.version.resources.bindings[2].text='https://other.supabase.co'
  ]) {
    const x=extendedFixture(); mutate(x); await assert.rejects(() => inspect(x));
  }
});
test('syntax check runs on all PRs and front-door bundling cannot publish', () => {
  const syntax=fs.readFileSync('.github/workflows/workflow-syntax.yml','utf8');
  assert.match(syntax,/^  pull_request:\n  workflow_dispatch:/m);
  const browser=fs.readFileSync('.github/workflows/playwright.yml','utf8');
  assert.match(browser,/wrangler deploy --dry-run --config wrangler\.frontdoor\.jsonc/);
  const access=fs.readFileSync('.github/workflows/access-boundary-audit.yml','utf8');
  assert.match(access,/node scripts\/verify-frontdoor-version\.mjs/);
});

function extendedFixture() {
  const x=fixture();
  const bindings=[
    {name:"JUSSPAY",type:"service",service:"jusspay"},
    {name:"AI_RECEIPTS",type:"durable_object_namespace",class_name:"AiReceipts",namespace_id:"a".repeat(32)},
    {name:"FIRECRAWL_RESEARCH_BUDGET",type:"durable_object_namespace",class_name:"FirecrawlResearchBudget",namespace_id:"b".repeat(32)},
    {name:"AI_RATE_LIMIT",type:"ratelimit",namespace_id:"20261125",simple:{limit:5,period:60}},
    {name:"TT_FIRECRAWL_ENABLED",type:"plain_text",text:"false"},
    {name:"TT_EXA_ENABLED",type:"plain_text",text:"false"},
  ];
  x.settings.bindings.push(...structuredClone(bindings));
  x.version.resources.bindings.push(...structuredClone(bindings));
  return x;
}
test('reviewed research bindings require exact namespace, class and limit parity', async () => {
  assert.deepEqual(await inspect(extendedFixture()),{status:"configuration-consistent",activeVersion:"fixture-version",bindingCount:10});
  for (const mutate of [
    x=>x.version.resources.bindings.find(b=>b.name==="AI_RECEIPTS").namespace_id="c".repeat(32),
    x=>x.version.resources.bindings.find(b=>b.name==="FIRECRAWL_RESEARCH_BUDGET").class_name="Other",
    x=>x.version.resources.bindings.find(b=>b.name==="AI_RATE_LIMIT").simple.limit=6,
    x=>{for(const a of [x.settings.bindings,x.version.resources.bindings])a.find(b=>b.name==="AI_RATE_LIMIT").simple.period=120},
    x=>{for(const a of [x.settings.bindings,x.version.resources.bindings])delete a.find(b=>b.name==="AI_RECEIPTS").namespace_id},
    x=>{for(const a of [x.settings.bindings,x.version.resources.bindings])a.push({name:"UNKNOWN",type:"secret_text"})},
  ]) {const x=extendedFixture();mutate(x);await assert.rejects(()=>inspect(x));}
});

test('matching legacy bindings are insufficient for the current release contract', async () => {
  await assert.rejects(()=>inspect(fixture()),/Required front-door binding/);
  for(const name of ["AI_RECEIPTS","FIRECRAWL_RESEARCH_BUDGET","AI_RATE_LIMIT","TT_FIRECRAWL_ENABLED","TT_EXA_ENABLED"]){
    const x=extendedFixture();
    x.settings.bindings=x.settings.bindings.filter(b=>b.name!==name);
    x.version.resources.bindings=x.version.resources.bindings.filter(b=>b.name!==name);
    await assert.rejects(()=>inspect(x),/Required front-door binding/);
  }
  const x=extendedFixture();
  for(const b of [x.settings.bindings,x.version.resources.bindings])b.find(v=>v.name==="TT_EXA_ENABLED").text="maybe";
  await assert.rejects(()=>inspect(x),/Invalid research feature flag/);
});

test('matching metadata must still target Chief-independent Think Tank production bindings', async () => {
  for (const mutate of [
    b=>b.find(x=>x.name==="AI_RECEIPTS").script_name="other-worker",
    b=>b.find(x=>x.name==="AI_RECEIPTS").environment="preview",
    b=>b.find(x=>x.name==="FIRECRAWL_RESEARCH_BUDGET").dispatch_namespace="other-namespace",
    b=>b.find(x=>x.name==="AI_RATE_LIMIT").simple.mitigation_timeout=10,
  ]) {
    const x=extendedFixture();
    for (const b of [x.settings.bindings,x.version.resources.bindings]) mutate(b);
    await assert.rejects(()=>inspect(x));
  }
});
test('omitted mitigation timeout and explicit zero represent the same safe default', async () => {
  const x=extendedFixture();
  x.version.resources.bindings.find(b=>b.name==="AI_RATE_LIMIT").simple.mitigation_timeout=0;
  assert.equal((await inspect(x)).status,"configuration-consistent");
});

test('JussPay entitlement service must be present and target the reviewed production service', async () => {
  const missing=extendedFixture();
  missing.settings.bindings=missing.settings.bindings.filter(b=>b.name!=="JUSSPAY");
  missing.version.resources.bindings=missing.version.resources.bindings.filter(b=>b.name!=="JUSSPAY");
  await assert.rejects(()=>inspect(missing),/Required front-door binding missing or wrong type: JUSSPAY/);
  for(const mutate of [
    b=>b.service="other-worker",
    b=>b.environment="preview",
    b=>b.entrypoint="Other",
  ]){
    const x=extendedFixture();
    for(const list of [x.settings.bindings,x.version.resources.bindings])mutate(list.find(b=>b.name==="JUSSPAY"));
    await assert.rejects(()=>inspect(x),/Unexpected JUSSPAY service target/);
  }
  const drift=extendedFixture();
  drift.version.resources.bindings.find(b=>b.name==="JUSSPAY").service="other-worker";
  await assert.rejects(()=>inspect(drift),/Active service binding differs/);
});
