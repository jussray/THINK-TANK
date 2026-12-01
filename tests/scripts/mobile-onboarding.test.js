const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = file => readFileSync(join(__dirname, '../..', file), 'utf8');
test('Think Tank welcome routes to signup, sign-in and local exploration', () => {
  const welcome = read('onboarding.html');
  assert.match(welcome, /class="tt-welcome"/);
  assert.doesNotMatch(welcome, /PromptOS/i);
  assert.match(welcome, /href="\.\/create-account\.html"/);
  assert.match(welcome, /href="\.\/signin\.html"/);
  assert.match(welcome, /href="\.\/index\.html#start" data-testid="continue-to-interview"/);
});
test('mobile account layout targets existing forms without replacing authentication', () => {
  assert.match(read('assets/auth.css'), /body:has\(#signin-form\) \.hero-copy,body:has\(#create-form\) \.hero-copy\{display:none;\}/);
  assert.match(read('assets/auth.css'), /\.input input\{font-size:16px;\}/);
  assert.match(read('assets/auth-entry.js'), /\/api\/auth\/me/);
  assert.match(read('assets/auth-entry.js'), /\/api\/auth\/login/);
});
