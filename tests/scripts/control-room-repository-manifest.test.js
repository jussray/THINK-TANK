const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('.control-room/repository.manifest.json'));
test('Think Tank owns its repository verification identity', () => {
  assert.equal(manifest.projectId, 'think-tank');
  assert.deepEqual(manifest.repository, {provider:'github',identifier:'jussray/THINK-TANK',defaultBranch:'main'});
  assert.equal(manifest.buildAssist.enabled, false);
});
test('Control Room declarations resolve to real source and job markers', () => {
  const workflow = read('.github/workflows/access-boundary-audit.yml');
  const ids = new Set();
  for (const signal of manifest.verification.requiredSignals) {
    assert.ok(!ids.has(signal.id));
    ids.add(signal.id);
    assert.equal(signal.required, true);
    assert.ok(workflow.includes('\n  '+signal.name+':'));
  }
  for (const capability of manifest.capabilities) {
    for (const file of capability.evidencePaths) assert.ok(fs.statSync(path.join(root,file)).isFile());
    for (const assertion of capability.usageAssertions) {
      assert.ok(capability.evidencePaths.includes(assertion.path));
      assert.ok(read(assertion.path).includes(assertion.marker));
    }
    for (const signal of capability.requiredSignals) assert.ok(ids.has(signal));
  }
  const live = manifest.capabilities.find(c=>c.id==='frontdoor-configuration-verification');
  assert.ok(live);
  assert.ok(live.requiredSignals.includes('live-configuration-audit'));
  assert.match(workflow,/live-configuration-audit:[\s\S]*?needs: source-contract/);
  assert.match(workflow,/run: node scripts\/verify-frontdoor-version\.mjs/);
  assert.doesNotMatch(workflow,/continue-on-error:\s*true/);
});
