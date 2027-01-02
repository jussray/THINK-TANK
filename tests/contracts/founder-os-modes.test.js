import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('THINK-TANK founder OS modes have distinct project-specific tiers and hard boundaries', () => {
  const agents = read('AGENTS.md');
  const think = read('.agents/skills/think-tank-superthink-os/SKILL.md');
  const speed = read('.agents/skills/think-tank-superspeed-os/SKILL.md');
  const makeover = read('.agents/skills/think-tank-makeover-os/SKILL.md');

  assert.match(agents, /\/superthink/);
  assert.match(agents, /\/superspeed/);
  assert.match(agents, /\/makeover/);
  for (const tier of ['Question', 'Evidence', 'Synthesis', 'Challenge']) assert.match(think, new RegExp(tier));
  for (const tier of ['Scan', 'Score', 'Reconcile', 'Proof']) assert.match(speed, new RegExp(tier));
  assert.match(makeover, /Record → Rubric → Synthesis → Recovery/);
  assert.match(makeover, /Never present deterministic local roles as production AI/);
  assert.match(makeover, /No agent may move anyone's money/);
  assert.match(makeover, /Human-impacting decisions remain with the relevant human/);
  assert.match(makeover, /fail closed/);
});
