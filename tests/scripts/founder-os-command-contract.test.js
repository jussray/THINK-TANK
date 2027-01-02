const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('Think Tank founder OS modes remain tiered, project-specific, and non-authorizing', () => {
  const ids = ['superthink', 'superspeed', 'makeover'];
  for (const id of ids) {
    const skill = fs.readFileSync(`systems/skills/local-${id}/SKILL.md`, 'utf8');
    const metadata = fs.readFileSync(`systems/skills/local-${id}/skill.yaml`, 'utf8');
    assert.match(skill, /## Tiers/);
    assert.match(skill, /## Commands/);
    assert.match(skill, /## Authority and killswitches/);
    assert.match(skill, /global-founder-stop/);
    assert.match(skill, /privacy-security-stop/);
    assert.match(metadata, /authority: non_authorizing/);
    assert.match(metadata, /operation-stop/);
  }
  const agents = fs.readFileSync('AGENTS.md', 'utf8');
  const router = fs.readFileSync('systems/skills/local-capability-mode-router/SKILL.md', 'utf8');
  for (const command of ['/superthink', '/superspeed', '/makeover']) {
    assert.ok(agents.includes(command));
    assert.ok(router.includes(command));
  }
  assert.match(agents, /deterministic.*V0|deterministic founder interview/i);
  assert.match(agents, /approved.*PNG|founder-approved/i);
});
