const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const workflow = fs.readFileSync('.github/workflows/codeql.yml','utf8');
test('CodeQL scans main and pull requests without executing pull_request_target',()=>{
  assert.match(workflow,/^  push:\n    branches: \[main\]/m);
  assert.match(workflow,/^  pull_request:\n    branches: \[main\]/m);
  assert.doesNotMatch(workflow,/pull_request_target|continue-on-error|paths-ignore/);
});
test('CodeQL uses pinned init and analyze actions with scoped upload access',()=>{
  const init=workflow.match(/github\/codeql-action\/init@([a-f0-9]{40})/);
  const analyze=workflow.match(/github\/codeql-action\/analyze@([a-f0-9]{40})/);
  assert.ok(init && analyze);
  assert.equal(init[1],analyze[1]);
  assert.match(workflow,/^      security-events: write$/m);
  assert.match(workflow,/persist-credentials: false/);
  assert.match(workflow,/languages: javascript-typescript/);
  assert.match(workflow,/build-mode: none/);
});
