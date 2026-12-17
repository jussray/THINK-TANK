const { test, expect } = require('@playwright/test');

test('account credentials remain disabled when the secure API is unavailable', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({status:503,contentType:'application/json',body:'{"error":"Account service unavailable"}'}));
  for (const path of ['/signin.html', '/create-account.html']) {
    await page.goto(path);
    await expect(page.locator('#accountStatus')).toContainText('not available');
    await expect(page.locator('#email')).toBeDisabled();
    await expect(page.locator('#password')).toBeDisabled();
    await expect(page.getByRole('link', { name: 'Explore locally without an account' })).toHaveCount(0);
  }
});

test('verified sign-in navigates to the workspace without URL credential leakage', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({status:401,contentType:'application/json',body:'{"service":"think-tank-auth-v1","error":"Sign in required"}'}));
  await page.route('**/api/auth/login', route => route.fulfill({status:200,contentType:'application/json',body:'{"user":{"userId":"test-user","email":"a@example.test"}}'}));
  await page.goto('/signin.html');
  await expect(page.locator('#email')).toBeEnabled();
  await expect(page.locator('#password')).toBeEnabled();
  await page.locator('#email').fill('a@example.test');
  await page.locator('#password').fill('a-strong-demo-password');
  await page.locator('#signin-form').getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/workspace\.html$/);
  expect(page.url()).not.toContain('a@example.test');
  expect(page.url()).not.toContain('a-strong-demo-password');
});

test('email-code sign-in uses its own endpoints and keeps the code out of the URL', async ({ page }) => {
  const email = 'a@example.test';
  const code = '246810';
  await page.route('**/api/auth/me', route => route.fulfill({ status: 401, json: { service: 'think-tank-auth-v1' } }));
  await page.route('**/api/auth/providers', route => route.fulfill({ json: { providers: [] } }));
  await page.route('**/api/auth/request-code', route => route.fulfill({ status: 202, json: { message: 'Check your email for a sign-in code.' } }));
  await page.route('**/api/auth/verify-code', route => route.fulfill({ json: { user: { userId: 'test-user', email } } }));
  let passwordRequests = 0;
  await page.route('**/api/auth/login', route => {
    passwordRequests++;
    return route.fulfill({ status: 400, json: { error: 'Unexpected password sign-in' } });
  });

  await page.goto('/signin.html');
  await page.getByLabel('Email', { exact: true }).fill(email);
  const section = page.getByRole('region', { name: 'Email code sign-in' });
  const requested = page.waitForRequest('**/api/auth/request-code');
  await section.getByRole('button', { name: 'Email me a sign-in code', exact: true }).click();
  expect((await requested).postDataJSON()).toEqual({ email });
  await expect(page.locator('#accountStatus')).toContainText('Check your email');
  await section.getByRole('textbox', { name: 'Sign-in code', exact: true }).fill(code);
  const verified = page.waitForRequest('**/api/auth/verify-code');
  await section.getByRole('button', { name: 'Sign in with code', exact: true }).click();
  expect((await verified).postDataJSON()).toEqual({ email, code });
  await expect(page).toHaveURL(/workspace\.html$/);
  expect(page.url()).not.toContain(email);
  expect(page.url()).not.toContain(code);
  expect(passwordRequests).toBe(0);
});

test('signup requires consent and password match before using the account API', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({status:401,contentType:'application/json',body:'{"service":"think-tank-auth-v1","error":"Sign in required"}'}));
  let signupCalls=0;
  await page.route('**/api/auth/signup', route => {signupCalls++;return route.fulfill({status:202,contentType:'application/json',body:'{"message":"Check your email to verify your account, then sign in."}'});});
  await page.goto('/create-account.html');
  await expect(page.locator('#name')).toBeDisabled();
  await expect(page.locator('#email')).toBeEnabled();
  await page.locator('#email').fill('a@example.test');
  await page.locator('#password').fill('a-strong-demo-password');
  await page.locator('#confirm').fill('different-password');
  await page.locator('input[name="accountConsent"]').check();
  await page.getByRole('button', {name:/Create account/i}).click();
  await expect(page.locator('#accountStatus')).toContainText('Passwords do not match');
  expect(signupCalls).toBe(0);
  await page.locator('#confirm').fill('a-strong-demo-password');
  await page.getByRole('button', {name:/Create account/i}).click();
  await expect(page.locator('#accountStatus')).toContainText('Check your email');
  expect(signupCalls).toBe(1);
});

test('account outage never offers an anonymous workspace shortcut', async ({page}) => {
  await page.route('**/api/auth/me', route => route.fulfill({status:503,contentType:'application/json',body:'{}'}));
  await page.goto('/signin.html');
  await expect(page.locator('#accountStatus')).toContainText('Workspace access is paused');
  await expect(page.locator('a[href="./index.html"], a[href="./workspace.html"]')).toHaveCount(0);
  await expect(page.locator('#password')).toBeDisabled();
});

test('auth pages have no horizontal overflow on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/signin.html', '/create-account.html']) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('public landing contains account entry, not signed-in navigation or app panels', async ({page}) => {
  await page.goto('/landing.html');
  await expect(page.locator('.avatar, .icon-btn, .guide, .card-link, .app')).toHaveCount(0);
  await expect(page.locator('a.start-btn')).toHaveAttribute('href', './create-account.html');
  await expect(page.locator('a.ghost-btn')).toHaveAttribute('href', './signin.html');
  await expect(page.locator('a[href="./index.html"], a[href="./workspace.html"]')).toHaveCount(0);
});

test('password visibility is explicit, reversible and never submits credentials',async({page})=>{
  await page.route('**/api/auth/me',route=>route.fulfill({status:401,json:{service:'think-tank-auth-v1',error:'Sign in required'}}));
  let requests=0;
  await page.route('**/api/auth/login',route=>{requests++;return route.fulfill({status:400,json:{error:'Unexpected'}})});
  await page.goto('/signin.html');
  const password=page.locator('#password');
  await expect(password).toBeEnabled();
  await password.fill('synthetic-test-password');
  await page.getByRole('button',{name:'Show password'}).click();
  await expect(password).toHaveAttribute('type','text');
  await page.getByRole('button',{name:'Hide password'}).click();
  await expect(password).toHaveAttribute('type','password');
  expect(requests).toBe(0);
});

test('mobile account forms stay reachable at 320px without enabling unavailable services', async ({ page }) => {
  await page.setViewportSize({width: 320, height: 700});
  await page.route('**/api/auth/me', route => route.fulfill({status:503,contentType:'application/json',body:'{}'}));
  for (const path of ['/signin.html', '/create-account.html']) {
    await page.goto(path);
    await expect(page.locator('.card')).toBeVisible();
    await expect(page.locator('.hero-copy')).toBeHidden();
    await expect(page.locator('#email')).toBeDisabled();
    await expect(page.getByRole('link', {name:'Explore locally without an account'})).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
  }
});


test('ChatGPT entry is offered only when reported and requests the consented provider', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({status:401,contentType:'application/json',body:'{"service":"think-tank-auth-v1"}'}));
  await page.route('**/api/auth/providers', route => route.fulfill({status:200,contentType:'application/json',body:'{"providers":["chatgpt"]}'}));
  let payload;
  await page.route('**/api/auth/oauth/start', route => {
    payload=route.request().postDataJSON();
    return route.fulfill({status:400,contentType:'application/json',body:'{"error":"Unavailable"}'});
  });
  await page.goto('/create-account.html');
  const button=page.getByRole('button',{name:'Continue with ChatGPT'});
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('data-oai-siwc-button','');
  await expect(page.getByRole('button',{name:'Continue with Google'})).toHaveCount(0);
  await button.click();
  await expect(page.locator('#accountStatus')).toContainText('Please confirm');
  expect(payload).toBeUndefined();
  await page.locator('input[name="accountConsent"]').check();
  await button.click();
  await expect(page.locator('#accountStatus')).toContainText('Social sign-in could not start');
  expect(payload).toEqual({provider:'chatgpt',accountConsent:true});
});

test('social buttons appear only for configured providers and signup requires consent', async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({status:401,contentType:'application/json',body:'{"service":"think-tank-auth-v1"}'}));
  await page.route('**/api/auth/providers', route => route.fulfill({status:200,contentType:'application/json',body:'{"providers":["google"]}'}));
  let requests=0;
  await page.route('**/api/auth/oauth/start', route => {
    requests++;
    return route.fulfill({status:400,contentType:'application/json',body:'{"error":"Unavailable"}'});
  });
  await page.goto('/create-account.html');
  await expect(page.getByRole('button',{name:'Continue with Google'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Continue with Apple'})).toHaveCount(0);
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await expect(page.locator('#accountStatus')).toContainText('Please confirm');
  expect(requests).toBe(0);
  await page.locator('input[name="accountConsent"]').check();
  await page.getByRole('button',{name:'Continue with Google'}).click();
  await expect(page.locator('#accountStatus')).toContainText('Social sign-in could not start');
  expect(requests).toBe(1);
});
