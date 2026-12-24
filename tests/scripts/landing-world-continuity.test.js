// Protect the approved portal landscape across the public entrance.
// Source assertions only; Playwright still owns visual and journey proof.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../../landing.html'), 'utf8');

test('public entrance uses the same anchored scenic plate as the interview', () => {
  assert.match(html, /body::after\s*\{[^}]*position:fixed;[^}]*think-tank-hero-scene\.webp/s);
  assert.match(html, /\.hero-bg\s*\{\s*display:none;/);
  assert.match(html, /body\s*>\s*:is\(header,section,main,footer,\.grid\)/);
  assert.match(html, /body::after\s*\{[^}]*pointer-events:none;/s);
});

test('scene remains legible in day theme and still honors reduced motion', () => {
  assert.match(html, /body:has\(\.tt-theme-toggle:checked\)::after\s*\{/);
  assert.match(html, /@media\s*\(prefers-reduced-motion:reduce\)\s*\{\s*body::after\s*\{/);
  assert.match(html, /body::before\s*\{[^}]*height:env\(safe-area-inset-top,0px\)/s,
    'safe-area status strip must remain distinct from scene layer');
});

test('landing requires account entry and preserves the truth notice', () => {
  assert.match(html, /href="\.\/create-account\.html"/);
  assert.match(html, /href="\.\/signin\.html"/);
  assert.doesNotMatch(html, /href="\.\/(?:onboarding|index|workspace)\.html/);
  assert.doesNotMatch(html, /class="(?:card lift|guide-list|avatar)"/);
  assert.match(html, /id="truth"/);
});

test('lower truth and pricing panels use theme-aware readable glass without changing scenery', () => {
  const root = html.match(/:root\s*\{([^}]+)\}/s)[1];
  const day = html.match(/body:has\(\.tt-theme-toggle:checked\)\s*\{([^}]+)\}/s)[1];
  const token = (css, name) => css.match(new RegExp('--'+name+':\\s*([^;]+)'))?.[1];
  function hex(s) { return s.match(/#([0-9a-f]{6})/i)[1].match(/../g).map(x=>parseInt(x,16)); }
  function rgba(s) { return s.match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/).slice(1).map(Number); }
  function lum(rgb) { return rgb.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0); }
  function contrast(a,b) { const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
  for (const [name,css,backdrop] of [['night',root,255],['day',day,0]]) {
    const glass=rgba(token(css,'lower-glass'));
    assert.ok(glass[3]>=.9&&glass[3]<1,name+' glass must remain tinted but protect contrast');
    const worst=glass.slice(0,3).map(v=>v*glass[3]+backdrop*(1-glass[3]));
    for(const color of ['ink','ink-dim','violet-soft'])assert.ok(contrast(hex(token(css,color)),worst)>=4.5,name+' '+color+' contrast must reach 4.5 even with worst-case scenic backdrop');
  }
  assert.match(html,/#truth,#pricing\s*\{[^}]*background:var\(--lower-glass\);[^}]*color:var\(--ink-dim\);font-size:15px/s);
  assert.match(html,/#truth h2,#pricing h2\s*\{\s*color:var\(--ink\)/);
  assert.match(html,/#truth a\s*\{\s*color:var\(--violet-soft\)/);
  assert.match(html,/@media\(prefers-reduced-transparency:reduce\)\{\s*#truth,#pricing\s*\{\s*backdrop-filter:none;background:var\(--panel\)/);
});
