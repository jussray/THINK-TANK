// Validate real source topology, not public README implementation prose.
// These source fixtures cannot certify current provider settings or account login.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = path => fs.readFileSync(path, 'utf8');

const loadContract = () => import('../../scripts/public-access-source-contract.mjs');
function topology(parseSourceConfig) {
  return {
    front: parseSourceConfig(read('wrangler.frontdoor.jsonc')),
    origin: parseSourceConfig(read('wrangler.jsonc')),
    publicFace: read('PUBLIC_FACE.md'),
    discovery: JSON.parse(read('discovery/project.json')),
  };
}
test('source manifests preserve separate public identity, protected origin, alias and account boundary', async () => {
  const { assertPublicAccessSource, parseSourceConfig } = await loadContract();
  assertPublicAccessSource(topology(parseSourceConfig));
});

test('source topology guard rejects wrong origin routing, target, alias and missing account boundary', async () => {
  const { assertPublicAccessSource, parseSourceConfig } = await loadContract();
  const fixture = () => topology(parseSourceConfig);
  const wrongRoute = fixture();
  wrongRoute.origin.routes = [{ pattern: 'thinktank.jussco.company/*', zone_name: 'jussco.company' }];
  assert.throws(() => assertPublicAccessSource(wrongRoute), /protected hostname/);
  const extraRoute = fixture();
  extraRoute.origin.routes.push({ pattern: 'www.thinktank.jussco.company/*', zone_name: 'jussco.company' });
  assert.throws(() => assertPublicAccessSource(extraRoute), /protected hostname/);
  const wrongTarget = fixture();
  wrongTarget.front.services.find(s => s.binding === 'APP').service = 'unknown-placeholder';
  assert.throws(() => assertPublicAccessSource(wrongTarget), /protected production origin/);
  const wrongWorker = fixture();
  wrongWorker.front.name = 'wrong-public-worker';
  assert.throws(() => assertPublicAccessSource(wrongWorker), /front-door identity/);
  const wrongAlias = fixture();
  wrongAlias.discovery.publicPage = 'https://example.invalid/';
  assert.throws(() => assertPublicAccessSource(wrongAlias), /alias identity/);
  const wrongPolicy = fixture();
  wrongPolicy.publicFace = wrongPolicy.publicFace.replace('workspace access requires a verified account', 'workspace is anonymous');
  assert.throws(() => assertPublicAccessSource(wrongPolicy), /verified account/);
});

test('real access-policy validator enforces intentional public bypass and explicit owner-only origin', async () => {
  const { assertAccessBoundary } = await import('../../scripts/access-boundary-contract.mjs');
  const fixture = () => {
    const owners = [{ email: { email: 'fixture-owner@example.invalid' } }];
    return {
      publicApp: { name: 'think-tank-public-front-door - Public Only', type: 'self_hosted',
        destinations: [{ type: 'worker', worker_id: 'fixture-public' }],
        policies: [{ name: 'Public homepage Worker bypass', decision: 'bypass', reusable: false,
          include: [{ everyone: {} }], exclude: [], require: [] }] },
      originApp: { name: 'think-tank - Cloudflare Workers', type: 'self_hosted',
        destinations: [{ type: 'worker', worker_id: 'fixture-origin' }],
        policies: [{ name: 'Think Tank origin - owner mailboxes', decision: 'allow', reusable: false,
          include: structuredClone(owners), exclude: [], require: [] }] },
      ownerPolicy: { name: 'Allow founder owner mailboxes', decision: 'allow', include: owners },
      frontSettings: { bindings: [{ name: 'APP', type: 'service', service: 'think-tank', environment: 'production' }] },
    };
  };
  assert.deepEqual(assertAccessBoundary(fixture()), {
    publicBypass: true, originOwnerOnly: true, ownerIdentityCount: 1, serviceBinding: true,
  });
  const wrongPublic = fixture();
  wrongPublic.publicApp.policies[0].decision = 'allow';
  assert.throws(() => assertAccessBoundary(wrongPublic), /bypass/i);
  const sharedLogin = fixture();
  sharedLogin.originApp.policies[0] = { name: 'Login', decision: 'non_identity', reusable: true,
    include: [{ linked_app_token: { app_uid: 'fixture' } }] };
  assert.throws(() => assertAccessBoundary(sharedLogin), /owner-only|origin/i);
  const broadOrigin = fixture();
  broadOrigin.originApp.policies[0].include = [{ everyone: {} }];
  assert.throws(() => assertAccessBoundary(broadOrigin), /email|owner/i);
  const wrongName = fixture();
  wrongName.originApp.policies[0].name = 'fixture wrong owner policy';
  assert.throws(() => assertAccessBoundary(wrongName), /owner-only|origin/i);
});

test('actual front-door source welcomes anonymous visitors but never forwards their workspace request', async () => {
  const { default: frontdoor } = await import('../../worker/frontdoor.mjs');
  let forwarded = 0;
  const env = {
    PUBLIC_ORIGIN: 'https://thinktank.jussco.company',
    SUPABASE_URL: 'https://auth-example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture_not_a_credential',
    APP: { async fetch() { forwarded++; return new Response('public fixture'); } },
  };
  const publicPage = await frontdoor.fetch(new Request(env.PUBLIC_ORIGIN + '/'), env);
  assert.equal(publicPage.status, 200);
  assert.equal(forwarded, 1);
  const privatePage = await frontdoor.fetch(new Request(env.PUBLIC_ORIGIN + '/workspace.html'), env);
  assert.equal(privatePage.status, 303);
  assert.equal(privatePage.headers.get('Location'), '/');
  assert.equal(privatePage.headers.get('Cache-Control'), 'private, no-store');
  assert.match(privatePage.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(forwarded, 1, 'anonymous workspace request must not reach protected origin');
});

test('public README retains product positioning without exposing topology or stale access claims', async (t) => {
  const { assertPublicReadme, assertReadmeTransition } = await loadContract();
  const readme = read('README.md');
  const status = assertReadmeTransition(readme);
  if (status === 'unchanged-legacy-disclosure') {
    t.diagnostic('Known exact unchanged legacy README is transitional only; clean concise README still required.');
    assert.throws(() => assertPublicReadme(readme), /discloses protected topology/);
    assert.throws(() => assertReadmeTransition(readme + '\n'), /discloses protected topology/,
      'even one changed byte must not qualify for the legacy exception');
  } else {
    assert.equal(status, 'clean');
    assertPublicReadme(readme);
  }
});

test('strict public README guard permits public outcomes and rejects new implementation disclosure', async () => {
  const { assertPublicReadme, assertReadmeTransition } = await loadContract();
  const product = '# Think Tank\nTurn an idea into a clearer next step.\nHosted access remains unverified.\n';
  assert.doesNotThrow(() => assertPublicReadme(product));
  assert.equal(assertReadmeTransition(product), 'clean');
  for (const detail of [
    'think-tank-public-front-door',
    'https://thinktank-app.jussco.company/',
    'workspace.html is private',
    'Think Tank origin - owner mailboxes',
    'Allow founder owner mailboxes',
    'Public homepage Worker bypass',
    '`Bypass` → `Everyone`',
    'linked_app_token',
    'shared `Login` policy',
    'currently includes a One-time PIN identity provider',
    'temporary 302',
  ]) {
    assert.throws(() => assertReadmeTransition(product + detail + '\n'),
      /discloses protected topology|stale access claim/);
  }
});
