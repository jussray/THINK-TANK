import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCutover } from '../../scripts/verify-build-cutover.mjs';

const tag = '0123456789abcdef0123456789abcdef';
const target = 'think-tank-public-front-door';
const worker = { id: target, tag };
const ok = result => ({ success: true, result });
const route = '/builds/workers/' + tag + '/triggers';

test('checks the immutable script tag rather than the Worker display name', async () => {
  const paths = [];
  const result = await verifyCutover('secure-front-door', async path => {
    paths.push(path);
    if (path === '/workers/scripts') return ok([worker, { id: 'think-tank', tag: 'a'.repeat(32) }]);
    assert.equal(path, route);
    return ok([]);
  });
  assert.deepEqual(paths, ['/workers/scripts', route]);
  assert.deepEqual(result, {worker: target, triggers: 0, verified: true, providerMutation: false});
});

test('rejects any configured trigger even if it is labelled disabled', async () => {
  await assert.rejects(verifyCutover('secure-front-door', async path =>
    path === '/workers/scripts' ? ok([worker]) : ok([{enabled:false}])), /Trigger still configured/);
});

test('unknown target, missing or duplicate identity cannot pass', async () => {
  await assert.rejects(verifyCutover('elsewhere', () => assert.fail('unexpected provider request')), /Unknown/);
  for (const list of [[], [worker, worker], [{id:target, tag:target}]]) {
    await assert.rejects(verifyCutover('secure-front-door', async () => ok(list)), /identity/);
  }
});

test('failed or ambiguous provider reads cannot pass', async () => {
  for (const v of [{success:false,result:[]}, ok({triggers:[]}), {...ok([]),result_info:{total_count:1}}]) {
    await assert.rejects(verifyCutover('secure-front-door', async path =>
      path === '/workers/scripts' ? ok([worker]) : v), /complete/);
  }
});
