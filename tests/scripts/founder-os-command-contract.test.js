const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
test('Think Tank public founder OS registrations do not expose private methods',()=>{
 for(const id of ['superthink','superspeed','makeover']){
  const skill=fs.readFileSync(`systems/skills/local-${id}/SKILL.md`,'utf8');
  assert.match(skill,/Public command identifier only/);
  assert.match(skill,/executionAllowed: false/);
  assert.match(skill,/private founder-controlled source/);
  assert.doesNotMatch(skill,/## Tiers|## Framework|## Invocation prompt/);
 }
 const agents=fs.readFileSync('AGENTS.md','utf8');
 for(const cmd of ['/superthink','/superspeed','/makeover']) assert.ok(agents.includes(cmd));
});
