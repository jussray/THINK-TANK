const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

test('approved cinematic journey has responsive desktop and mobile browser receipts', async ({ page }) => {
  const output = path.resolve(process.cwd(), 'visual-proof');
  fs.mkdirSync(output, { recursive: true });
  for (const viewport of [{name:'desktop',width:1536,height:1024},{name:'mobile',width:390,height:844}]) {
    await page.setViewportSize({width:viewport.width,height:viewport.height});
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('Where ideas become');
    await expect(page.locator('h1')).toContainText('companies.');
    await expect(page.getByTestId('truth-boundary')).toContainText('not external market validation');
    await expect(page.getByTestId('idea-input')).toBeVisible();
    await expect(page.getByRole('heading', {name:'Four perspectives. One stronger idea.'})).toBeVisible();
    await expect(page.getByTestId('export-record')).toBeVisible();
    // One anchored atmospheric world belongs to body::before, not an isolated hero crop.
    const world = await page.locator('body').evaluate(el => {
      const style = getComputedStyle(el, '::before');
      return {
        backgroundImage: style.backgroundImage,
        position: style.position,
        pointerEvents: style.pointerEvents
      };
    });
    expect(world.backgroundImage).toContain('think-tank-hero-scene.webp');
    expect(world.position).toBe('fixed');
    expect(world.pointerEvents).toBe('none');
    const image = await page.request.get('/assets/think-tank-hero-scene.webp');
    expect(image.ok()).toBe(true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, viewport.name + ' horizontal overflow').toBe(false);
    await page.screenshot({path:path.join(output, 'think-tank-'+viewport.name+'.png'),fullPage:true,animations:'disabled'});
  }
});

test('completed interview reveals source-grounded results and survives reload', async ({ page }) => {
  const output = path.resolve(process.cwd(),'visual-proof');
  fs.mkdirSync(output,{recursive:true});
  await page.setViewportSize({width:1536,height:1024});
  await page.goto('/');
  await page.getByTestId('idea-input').fill('A guided idea studio for independent makers and founders.');
  await page.getByTestId('start-interview').click();
  const responses = [
    'Independent makers funding their own early decisions about unmet customer needs.',
    'They use spreadsheets, interviews, friends, and general chatbots.',
    'They would switch when a clear first-pass record saves their time.',
    'Their accumulated decision history and revisions create defensibility.'
  ];
  for (const response of responses) {
    await page.getByTestId('answer-input').fill(response);
    await page.getByTestId('submit-answer').click();
  }
  await expect(page.locator('#resultsLive')).toBeVisible();
  await expect(page.locator('#resultScore')).toContainText('/10');
  await expect(page.locator('#resultCritique')).not.toBeEmpty();
  await expect(page.locator('#resultPattern')).not.toBeEmpty();
  await page.screenshot({path:path.join(output,'think-tank-completed-results.png'),fullPage:true,animations:'disabled'});
  await page.reload();
  await expect(page.locator('#resultsLive')).toBeVisible();
  await expect(page.locator('#resultScore')).toContainText('/10');
});

test('cinematic polish retains mobile focus and reduced-motion support', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/');
  expect(await page.locator('.rolecard .orb').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
  const input=page.getByTestId('idea-input');
  await input.focus();
  expect(await input.evaluate(el=>getComputedStyle(el).outlineStyle)).toBe('solid');
  await expect(page.locator('.result-tab').first()).toHaveCSS('min-height','44px');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
});


test('phone home keeps the real workspace navigation visible and reaches its own coherent working surface', async ({page})=>{
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:844});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto('/');
    const workspaceLink=page.getByTestId('open-workspace');
    await expect(workspaceLink).toBeVisible();
    await expect(workspaceLink).toHaveAttribute('href','./workspace.html');
    const navBox=await workspaceLink.boundingBox();expect(navBox.x+navBox.width).toBeLessThanOrEqual(width);
    await expect(page.getByTestId('start-interview')).toBeVisible();
    expect(await page.locator('#start .panel-head').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getBoundingClientRect().width;})).toBeGreaterThan(10);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
    await workspaceLink.click();
    await expect(page).toHaveURL(/workspace\.html$/);
    await expect(page.getByTestId('workspace-boundary')).toContainText('not external market evidence');
    await expect(page.getByTestId('workspace-export-selected')).toBeVisible();
    await expect(page.getByTestId('workspace-export-all')).toBeVisible();
    expect(await page.locator('h1').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getBoundingClientRect().width;})).toBeGreaterThan(10);
    expect(await page.getByTestId('workspace-export-selected').evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getBoundingClientRect().width;})).toBeGreaterThan(10);
    expect(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundImage)).toContain('think-tank-hero-scene.webp');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth)).toBe(false);
  }
});
