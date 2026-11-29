const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');

test('reuses the configured endpoint resolver without relaxing per-token verification', async () => {
  const fixture = 'data:text/javascript,' + encodeURIComponent(`
    export const created = [];
    export const verified = [];
    export function createRemoteJWKSet(url) {
      const resolver = { url: url.href };
      created.push(resolver);
      return resolver;
    }
    export async function jwtVerify(token, resolver, options) {
      verified.push({ token, resolver, options });
      if (token === 'reject') throw new Error('fixture rejected');
      return { payload: { sub: 'fixture-user' } };
    }
  `);
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (specifier === 'jose') return { url: fixture, shortCircuit: true };
    return next(specifier, context);
  }});
  const jose = await import(fixture);
  let auth;
  try {
    auth = await import('../../repair-candidate/auth/verified-identity.ts');
  } finally {
    hook.deregister();
  }
  const config = { issuer: 'https://identity.example', audience: 'think-tank', jwksUrl: 'https://identity.example/keys' };
  const verify = auth.verifyBearerIdentity;
  const ok = { userId: 'fixture-user', token: 'valid' };
  const pair = await Promise.all([verify('Bearer valid', config), verify('Bearer valid', config)]);
  assert.deepEqual(pair, [ok, ok]);
  assert.equal(jose.created.length, 1);
  assert.strictEqual(jose.verified[0].resolver, jose.verified[1].resolver);
  const changedAudience = { ...config, audience: 'another-audience' };
  assert.equal(await verify('Bearer reject', changedAudience), null);
  assert.deepEqual(jose.verified[2].options, {
    issuer: config.issuer, audience: changedAudience.audience, algorithms: ['RS256']
  });
  assert.equal(jose.created.length, 1);
  assert.equal(await verify('Bearer valid', { ...config, jwksUrl: 'invalid-url' }), null);
  await verify('Bearer valid', { ...config, jwksUrl: 'https://other.example/keys' });
  assert.equal(jose.created.length, 2);
  assert.notStrictEqual(jose.verified[0].resolver, jose.verified.at(-1).resolver);
});
