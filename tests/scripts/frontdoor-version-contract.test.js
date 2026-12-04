const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fixture = ()=>{const b=[{name:"APP",type:"service",service:"think-tank",environment:"production"},{name:"PUBLIC_ORIGIN",type:"plain_text",text:"https://thinktank.jussco.company"},{name:"SUPABASE_URL",type:"plain_text",text:"https://example.supabase.co"},{name:"SUPABASE_PUBLISHABLE_KEY",type:"plain_text",text:"publishable-fixture-not-a-real-key"},{name:"AI_RATE_LIMIT",type:"ratelimit",namespace_id:"20261125",simple:{limit:5,period:60}},{name:"AI_RECEIPTS",type:"durable_object_namespace",class_name:"AiReceipts",namespace_id:"fixture-do-namespace"}];return {deployments:[{versions:[{version_id:"fixture-version",percentage:100}]}],settings:{bindings:b},version:{id:"fixture-version",resources:{bindings:structuredClone(b),script_runtime:{compatibility_date:"2026-10-16"}}}}};
async function inspect(value) {
  const { inspectFrontdoorVersion } = await import('../../scripts/frontdoor-version-contract.mjs');
  return inspectFrontdoorVersion(value);
}
test('matching active account configuration returns no binding values', async () => {
  const receipt = await inspect(fixture());
  assert.deepEqual(receipt, {status:'configuration-consistent',activeVersion:'fixture-version',bindingCount:6});
});
test('settings present but active version missing account bindings fails closed with names only', async () => {
  const x = fixture(); x.version.resources.bindings = x.version.resources.bindings.slice(0,1);
  await assert.rejects(
    () => inspect(x),
    error => {
      assert.match(error.message, /binding set drift/);
      assert.match(error.message, /current-only=.*PUBLIC_ORIGIN/);
      assert.match(error.message, /current-only=.*SUPABASE_URL/);
      assert.match(error.message, /current-only=.*AI_RATE_LIMIT/);
      assert.match(error.message, /current-only=.*AI_RECEIPTS/);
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
    const x=fixture(); mutate(x); await assert.rejects(() => inspect(x));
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

test('matching legacy settings cannot certify without required AI runtime bindings', async () => {
  const x=fixture();
  x.settings.bindings.splice(4);
  x.version.resources.bindings.splice(4);
  await assert.rejects(() => inspect(x), /Required AI/);
});
test('rate limit and receipt identity must match source and active version', async () => {
  for (const mutate of [
    x=>x.settings.bindings[4].simple.limit=6,
    x=>x.version.resources.bindings[4].simple.period=120,
    x=>x.settings.bindings[5].class_name='Wrong',
    x=>x.version.resources.bindings[5].namespace_id='other',
    x=>x.settings.bindings[5].script_name='other-worker',
    x=>{delete x.settings.bindings[5].namespace_id;delete x.version.resources.bindings[5].namespace_id;}
  ]) {
    const x=fixture(); mutate(x); await assert.rejects(() => inspect(x));
  }
});
