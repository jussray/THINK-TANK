// Fail closed before changing Think Tank's production deployment owner.
// This checks the checked-in workflow, not Cloudflare's actual provider settings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const workflow = fs.readFileSync(path.join(__dirname, '../../.github/workflows/deploy-worker.yml'), 'utf8');
const triggers = workflow.split('\non:\n')[1]?.split('\npermissions:\n')[0] || '';

test('deploy workflow never publishes merely because a PR merges into main', () => {
  assert.match(triggers, /^  workflow_dispatch:/m);
  assert.doesNotMatch(triggers, /^  push:/m);
  assert.doesNotMatch(triggers, /^  pull_request:/m);
});

test('manual deployment requires an exact current-main SHA and explicit provider cutover', () => {
  assert.match(triggers, /expected_main_sha:/);
  assert.match(triggers, /workers_builds_cutover_confirmed:/);
  assert.match(triggers, /deploy_target:/);
  assert.match(triggers, /default: static-origin/);
  assert.match(triggers, /default: false/);
  assert.match(workflow, /\$GITHUB_REF.*refs\/heads\/main/);
  assert.match(workflow, /\$CUTOVER_CONFIRMED.*true/);
  assert.match(workflow, /\$EXPECTED_MAIN_SHA.*\^\[0-9a-f\]\{40\}\$/);
  assert.match(workflow, /\$GITHUB_SHA.*\$EXPECTED_MAIN_SHA/);
});

test('build is pinned and remote main is rechecked before deploying', () => {
  assert.match(workflow, /ref: \$\{\{ inputs\.expected_main_sha \}\}/);
  assert.match(workflow, /THINK_TANK_SOURCE_SHA: \$\{\{ inputs\.expected_main_sha \}\}/);
  const remoteChecks = workflow.match(/git ls-remote origin refs\/heads\/main/g) || [];
  assert.equal(remoteChecks.length, 2);
  const remoteRecheck = workflow.indexOf('Recheck main did not move before provider mutation');
  const deploy = workflow.indexOf('Deploy the selected Worker');
  assert.ok(remoteRecheck > 0 && deploy > remoteRecheck);
  assert.match(workflow.slice(deploy), /npx --no-install wrangler deploy --config wrangler\.jsonc/);
});

test('only an explicit secure front door selection deploys its canonical auth Worker', () => {
  const deploy = workflow.slice(workflow.indexOf('Deploy the selected Worker'));
  assert.match(deploy, /static-origin\)\s+npx --no-install wrangler deploy --config wrangler\.jsonc\s+;;/);
  assert.match(deploy, /secure-front-door\)[\s\S]*?npx --no-install wrangler deploy --config wrangler\.frontdoor\.jsonc --keep-vars\s+;;/);
  assert.match(deploy, /\*\).*Unknown deployment target.*exit 1/);
  assert.doesNotMatch(deploy, /wrangler\.front-door\.jsonc/);
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../wrangler.frontdoor.jsonc'), 'utf8'));
  assert.equal(config.name, 'think-tank-public-front-door');
  assert.equal(config.main, 'worker/frontdoor.mjs');
  assert.deepEqual(config.services, [
    { binding: 'APP', service: 'think-tank', environment: 'production' },
    { binding: 'JUSSPAY', service: 'jusspay' }
  ]);
  assert.equal(config.preview_urls, false);
  assert.equal(config.workers_dev, false);
  assert.equal(config.route, undefined);
  assert.equal(config.routes, undefined);
});

test('production verification is independent of deploy promotion', () => {
  assert.match(workflow, /npm run build\n/);
  assert.match(workflow, /npm run check:storage-boundary/);
  assert.match(workflow, /npm run check:domain-purity/);
  assert.match(workflow, /npm run test:unit/);
  assert.doesNotMatch(workflow, /result=VERIFIED|live_state: verified/);
});


test('secure front-door deployment requires an independent binding parity readback', () => {
  const deploy = workflow.indexOf('Deploy the selected Worker');
  const verify = workflow.indexOf('Verify deployed secure front-door binding parity');
  assert.ok(deploy >= 0 && verify > deploy);
  const check = workflow.slice(verify);
  assert.match(check, /if: inputs.deploy_target == 'secure-front-door'/);
  assert.match(check, /CLOUDFLARE_ACCESS_READ_TOKEN: \$\{\{ secrets\.CLOUDFLARE_ACCESS_READ_TOKEN \}\}/);
  assert.match(check, /run: node scripts\/verify-frontdoor-version\.mjs/);
  assert.doesNotMatch(check, /continue-on-error:/);
});

test('secure front-door deploy proves independent provider read access before mutation', () => {
  const preflight = workflow.indexOf('Verify independent read access before secure front-door deployment');
  const recheck = workflow.indexOf('Recheck main did not move before provider mutation');
  const deploy = workflow.indexOf('Deploy the selected Worker');
  assert.ok(preflight >= 0 && preflight < recheck && recheck < deploy);
  const step = workflow.slice(preflight,recheck);
  assert.match(step, /if: inputs.deploy_target == 'secure-front-door'/);
  assert.match(step, /CLOUDFLARE_ACCESS_READ_TOKEN: \$\{\{ secrets\.CLOUDFLARE_ACCESS_READ_TOKEN \}\}/);
  assert.match(step, /node scripts\/verify-access-boundary\.mjs/);
  assert.match(step, /node scripts\/verify-frontdoor-version\.mjs --preflight/);
  assert.doesNotMatch(step, /continue-on-error:/);
});
