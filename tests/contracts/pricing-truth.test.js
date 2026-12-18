// Pricing stays gated until JussPay billing is verified live: the landing
// must say paid plans are closed and must not link a checkout.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const landing = fs.readFileSync(path.join(__dirname, '../../landing.html'), 'utf8');
const worker = fs.readFileSync(path.join(__dirname, '../../front-door/worker.mjs'), 'utf8');

test('landing states paid enrollment is closed, no checkout', () => {
  assert.match(landing, /id="pricing"/);
  assert.match(landing, /Paid plans are not open yet/);
  assert.match(landing, /no card is collected/);
  assert.doesNotMatch(landing, /checkout\.stripe|buy\.stripe|\$29|\$99/);
});

test('front-door embedded landing carries the same gated pricing', () => {
  assert.match(worker, /Paid plans are not open yet/);
});
