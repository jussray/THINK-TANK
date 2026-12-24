const { test, expect } = require('@playwright/test');

// landing.html is a presentation surface. It must not claim capabilities V0 does
// not have, and it must not become a second front door that strands the app.
test('landing routes visitors to account creation', async ({ page }) => {
  await page.goto('/landing.html');

  await expect(page.getByRole('heading', { level: 1 })).toContainText('Where ideas become');

  const start = page.locator('a.start-btn');
  await expect(start).toHaveAttribute('href', './create-account.html');
  await start.click();
  await expect(page).toHaveURL(/create-account\.html$/);
  await expect(page.locator('#create-form')).toBeVisible();
  await expect(page.getByTestId('idea-input')).toHaveCount(0);
});

test('landing surface states the V0 truth boundary', async ({ page }) => {
  await page.goto('/landing.html');
  const truth = page.locator('#truth');

  await expect(truth).toContainText('verified sign-in');
  await expect(truth).toContainText('not proof of market demand');
  await expect(page.locator('.card-link, .guide-list, .avatar')).toHaveCount(0);

  const body = (await page.locator('body').innerText()).toLowerCase();
  for (const claim of ['$29', '$99', '/mo', 'unlimited interviews', 'api access included']) {
    expect(body).not.toContain(claim);
  }
});

test('landing surface has no horizontal overflow on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/landing.html');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('every landing image resolves', async ({ page }) => {
  await page.goto('/landing.html');
  const broken = await page.evaluate(() =>
    [...document.images].filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.getAttribute('src'))
  );
  expect(broken).toEqual([]);
});

for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 1000 }],
  ['mobile', { width: 390, height: 844 }]
]) {
  test('onboarding preserves browser state and fits ' + name, async ({ page, context }) => {
    await page.setViewportSize(viewport);
    await page.goto('/index.html');
    await page.getByTestId('idea-input').fill('A founder idea to preserve through onboarding.');
    await page.getByTestId('start-interview').click();
    await expect(page.locator('#sessionState')).toHaveText('QUESTION 1/4');
    const savedState = await context.storageState();
    await page.goto('/landing.html');
    await page.goto('/onboarding.html');
    await expect(page).toHaveURL(/onboarding\.html$/);
    await expect(page.locator('main')).toContainText('A verified account is required');
    await expect(page.locator('main')).toContainText('not market validation');
    await expect(page.getByRole('link', { name: 'Open My Ideas' })).toHaveAttribute('href', './index.html#idea-hub');
    expect(await context.storageState()).toEqual(savedState);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const broken = await page.evaluate(() => [...document.images].filter(img => !img.complete || img.naturalWidth === 0).length);
    expect(broken).toBe(0);
    require('fs').mkdirSync('visual-proof', { recursive: true });
    await page.screenshot({ path: 'visual-proof/think-tank-onboarding-' + name + '.png', fullPage: true });
  });
}


test('public portal shares one fixed landscape across desktop and mobile', async ({ page }) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const output = path.resolve(process.cwd(), 'visual-proof');
  fs.mkdirSync(output, { recursive: true });

  for (const viewport of [
    { name: 'desktop', width: 1536, height: 1024 },
    { name: 'mobile', width: 390, height: 844 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/landing.html');
    const scene = await page.evaluate(() => {
      const style = getComputedStyle(document.body, '::after');
      return {
        backgroundImage: style.backgroundImage,
        position: style.position,
        pointerEvents: style.pointerEvents
      };
    });
    expect(scene.backgroundImage).toContain('think-tank-hero-scene.webp');
    expect(scene.position).toBe('fixed');
    expect(scene.pointerEvents).toBe('none');
    expect(await page.locator('.hero-bg').evaluate(el => getComputedStyle(el).display)).toBe('none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
    await page.screenshot({
      path: path.join(output, 'think-tank-public-portal-' + viewport.name + '.png'),
      fullPage: true,
      animations: 'disabled'
    });
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.evaluate(() => getComputedStyle(document.body, '::after').animationName)).toBe('none');
});

test('public guide band shows four accurate role descriptions and account entry only',async({page})=>{
  await page.goto('/landing.html');
  await expect(page.locator('.public-guide')).toHaveCount(4);
  for(const name of ['The Critic','The Scorecard','The Synthesizer','The Matchmaker'])await expect(page.locator('.public-guide').getByRole('heading',{name})).toBeVisible();
  await expect(page.locator('#perspectives')).toContainText('deterministic feedback');
  await expect(page.locator('#perspectives a')).toHaveAttribute('href','./create-account.html');
  await page.emulateMedia({reducedMotion:'reduce'});
  expect(await page.locator('.public-guide img').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});

test('private mobile onboarding offers authenticated interview and workspace routes', async ({ page }) => {
  await page.setViewportSize({width: 320, height: 700});
  await page.goto('/onboarding.html');
  await expect(page.getByRole('heading', {level: 1})).toContainText('Where ideas become');
  await expect(page.getByRole('link', {name: 'Skip to interview', exact: true})).toHaveAttribute('href', './index.html#start');
  await expect(page.getByRole('link', {name: 'Open your workspace'})).toHaveAttribute('href', './workspace.html');
  await expect(page.locator('main')).toContainText('A verified account is required');
  await expect(page.getByTestId('continue-to-interview')).toHaveAttribute('href', './index.html#start');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId('continue-to-interview').click();
  await expect(page).toHaveURL(/index\.html#start$/);
});

test('welcome guide portraits have distinct motion and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/landing.html');
  const guides = page.locator('#perspectives .public-guide img');
  await expect(guides).toHaveCount(4);
  expect(await guides.evaluateAll(images => images.map(image => getComputedStyle(image).animationName)))
    .toEqual(['tt-guide-critic', 'tt-guide-score', 'tt-guide-synth', 'tt-guide-match']);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await guides.evaluateAll(images => images.map(image => getComputedStyle(image).animationName)))
    .toEqual(['none', 'none', 'none', 'none']);
  await expect(page.getByTestId('idea-input')).toHaveCount(0);
});

test('lower glass keeps About and Pricing readable in both themes on desktop and mobile',async({page})=>{
  for(const viewport of [{width:1440,height:1000},{width:390,height:844}]){
    await page.setViewportSize(viewport);
    await page.goto('/landing.html');
    for(const day of [false,true]){
      if(day)await page.locator('label[for="tt-theme-toggle"]').click();
      const state=await page.evaluate(()=>{
        const lum=rgb=>rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
        const parse=s=>s.match(/[\d.]+/g).map(Number);
        const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
        return Array.from(document.querySelectorAll('#truth,#pricing'),panel=>{
          const css=getComputedStyle(panel),bg=parse(css.backgroundColor),alpha=bg[3]??1;
          const backdrop=document.getElementById('tt-theme-toggle').checked?0:255;
          const worst=bg.slice(0,3).map(v=>v*alpha+backdrop*(1-alpha));
          const colors=[...panel.querySelectorAll('p,h2,h3,a,strong')].map(e=>parse(getComputedStyle(e).color).slice(0,3));
          return {alpha,contrast:Math.min(...colors.map(c=>ratio(c,worst))),size:parseFloat(css.fontSize),blur:css.backdropFilter};
        });
      });
      expect(state).toHaveLength(2);
      for(const panel of state){expect(panel.alpha).toBeGreaterThanOrEqual(.9);expect(panel.alpha).toBeLessThan(1);expect(panel.contrast).toBeGreaterThanOrEqual(4.5);expect(panel.size).toBeGreaterThanOrEqual(15);expect(panel.blur).not.toBe('none');}
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await expect(page.locator('#truth a[href="./signin.html"]')).toBeVisible();
      await expect(page.locator('#pricing')).toContainText('Paid enrollment is closed');
    }
  }
});
