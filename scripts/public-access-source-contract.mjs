// Source-only public/private boundary and public README disclosure contract.
// Provider configuration and live account/runtime proof remain separate gates.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assertProductionLiveOrigin } from './live-origin-policy.mjs';

const PUBLIC = 'https://thinktank.jussco.company/';
const WWW = 'https://www.thinktank.jussco.company/';
const ORIGIN = 'https://thinktank-app.jussco.company/';
const FRONT_WORKER = 'think-tank-public-front-door';
const ORIGIN_WORKER = 'think-tank';

// Current Wrangler JSONC has whole-line comments only. Reject unsupported
// syntax instead of stripping text from quoted URLs or changing semantics.
export function parseSourceConfig(source) {
  return JSON.parse(source.split(/\r?\n/).filter(line => !/^\s*\/\//.test(line)).join('\n'));
}

function requireMatch(text, pattern, message) {
  assert.ok(typeof text === 'string' && pattern.test(text), message);
}

export function assertPublicAccessSource({ front, origin, publicFace, discovery }) {
  assert.equal(front?.name, FRONT_WORKER, 'front-door identity mismatch');
  assert.equal(front?.main, 'worker/frontdoor.mjs', 'front-door entry mismatch');
  assert.equal(front?.preview_urls, false, 'front-door previews must remain off');
  assert.equal(front?.workers_dev, false, 'front-door default public hostname must remain off');
  assert.equal(front?.routes, undefined, 'public route assignment remains provider-managed');
  const app = Array.isArray(front?.services) ? front.services.filter(s => s.binding === 'APP') : [];
  assert.equal(app.length, 1, 'exactly one origin service binding required');
  assert.deepEqual(app[0], { binding: 'APP', service: ORIGIN_WORKER, environment: 'production' },
    'front-door service must target the protected production origin');
  assert.equal(origin?.name, ORIGIN_WORKER, 'origin identity mismatch');
  assert.equal(origin?.preview_urls, false, 'origin previews must remain off');
  assert.deepEqual(origin?.routes, [{ pattern: 'thinktank-app.jussco.company/*', zone_name: 'jussco.company' }],
    'origin must route exclusively to its protected hostname');

  // The existing product contract records desired aliases and account
  // boundaries. Those declarations do not attest current Cloudflare routing.
  requireMatch(publicFace, /workspace access requires a verified account/i,
    'workspace must require a verified account');
  requireMatch(publicFace, /Public entrance:\s*`https:\/\/thinktank\.jussco\.company\/`/,
    'canonical public entrance declaration changed');
  requireMatch(publicFace, /WWW alias:\s*`https:\/\/www\.thinktank\.jussco\.company\/`,\s*permanent 301 to\s+the canonical public hostname, preserving path and query string\./,
    'WWW alias and redirect preservation contract changed');
  requireMatch(publicFace, /Origin hostname:\s*`https:\/\/thinktank-app\.jussco\.company\/`/,
    'protected origin declaration changed');
  requireMatch(publicFace, /no public link or redirect sends users there/i,
    'public navigation must not target the protected origin');
  assert.equal(discovery?.publicPage, WWW, 'discovery alias identity mismatch');

  // Exercise the existing production-origin authority without a network call.
  assert.doesNotThrow(() => assertProductionLiveOrigin(PUBLIC, 'cloudflare-workers'));
  assert.doesNotThrow(() => assertProductionLiveOrigin(ORIGIN, 'cloudflare-workers'));
  assert.throws(() => assertProductionLiveOrigin(WWW, 'cloudflare-workers'),
    /approved Think Tank HTTPS hostname/, 'redirect alias must not attest live artifact bytes');
}

const PROTECTED_README = [
  /\bthink-tank-public-front-door\b/i,
  /\bthinktank-app\.jussco\.company\b/i,
  /\bworkspace\.html\b/i,
  /\bThink Tank origin\s*-\s*owner mailboxes\b/i,
  /\bAllow founder owner mailboxes\b/i,
  /\bPublic homepage Worker bypass\b/i,
  /\bBypass`?[^\r\n]{0,100}\bEveryone\b/i,
  /\b(?:non_identity|linked_app_token)\b/i,
  /\bshared\s+`?Login`?\s+policy\b/i,
];
const STALE_CLAIMS = /currently includes a One-time PIN identity provider|temporary 302|workspace behind Access/i;

export function assertPublicReadme(readme) {
  assert.equal(typeof readme, 'string', 'public README must be text');
  assert.ok(!PROTECTED_README.some(pattern => pattern.test(readme)),
    'public README discloses protected topology or access-policy internals');
  assert.ok(!STALE_CLAIMS.test(readme), 'public README contains a stale access claim');
}

// Transitional compatibility only. The existing main README already contains
// the old detailed topology. Permit that byte-identical document temporarily,
// without permitting new or modified disclosure. Independently enforce all
// source topology and runtime-policy tests. Remove this exact legacy allowance
// after the separate concise README change is merged and verified.
const LEGACY_README_SHA256 = '65b6ec8d79de7375873ff508453a7829ef71af92291a145162632a5ba7caa8a2';

export function assertReadmeTransition(readme) {
  assert.equal(typeof readme, 'string', 'public README must be text');
  const digest = createHash('sha256').update(readme, 'utf8').digest('hex');
  if (digest !== LEGACY_README_SHA256) {
    assertPublicReadme(readme);
    return 'clean';
  }
  // Preserve the previous prose invariant for the exact legacy document only.
  // No changed or newly added README may rely on this exception.
  const legacyRequired = [
    /`think-tank-public-front-door`/,
    /`workspace\.html` is private/,
    /https:\/\/thinktank\.jussco\.company\//,
    /https:\/\/www\.thinktank\.jussco\.company\//,
    /https:\/\/thinktank-app\.jussco\.company\//,
    /`Bypass`[^\n]*`Everyone`/,
    /Think Tank origin - owner mailboxes/,
    /no longer references the shared .*Login.* policy/,
  ];
  assert.ok(legacyRequired.every(pattern => pattern.test(readme)), 'legacy README invariant mismatch');
  assert.ok(!STALE_CLAIMS.test(readme), 'legacy README contains a stale access claim');
  return 'unchanged-legacy-disclosure';
}
