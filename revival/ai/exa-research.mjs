import { normalizeCandidateUrl } from '../../tools/firecrawl/source-url.mjs';

// Fixed public statistical research only; no user-entered query or private records.
const TOPICS = Object.freeze({
  retail: 'United States public retail industry statistics',
  education: 'United States public education technology statistics',
  productivity: 'United States public software industry statistics',
  accessibility: 'United States public accessibility technology research',
});
export const EXA_PUBLIC_TOPICS = Object.freeze(Object.keys(TOPICS));
const DOMAINS = Object.freeze(['census.gov', 'bls.gov', 'bea.gov', 'nsf.gov', 'ed.gov', 'ada.gov']);
const LIMIT = 3;
const MAX_BYTES = 131072;
const ENDPOINT = 'https://api.exa.ai/search';
function approvedHost(url) {
  const host = new URL(url).hostname;
  return DOMAINS.some(domain => host === domain || host.endsWith('.' + domain));
}
async function boundedJson(response) {
  if (!response.body || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '') ||
      Number(response.headers.get('content-length') || 0) > MAX_BYTES) {
    await response.body?.cancel();
    throw Error('EXA_INVALID_RESPONSE');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let size = 0, raw = '';
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw Error('EXA_INVALID_RESPONSE'); }
      raw += decoder.decode(value, {stream:true});
    }
    return JSON.parse(raw + decoder.decode());
  } finally { reader.releaseLock(); }
}

// The host must bind trusted authentication, tenant authorization and an atomic
// provider-specific budget. No default principal, automatic retry or fallback.
export async function researchExaCandidates(raw, config, deps) {
  if (config?.enabled !== true || typeof config.apiKey !== 'string' || !config.apiKey.trim()) {
    throw Error('EXA_DISABLED');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).some(key => !['topic','consent'].includes(key)) ||
      raw.consent !== true || typeof raw.topic !== 'string' || !Object.hasOwn(TOPICS, raw.topic)) {
    throw Error('EXA_INVALID_REQUEST');
  }
  if (typeof deps?.authenticate !== 'function' || typeof deps.authorizePublicResearch !== 'function' ||
      typeof deps.reserveBudget !== 'function' || typeof deps.fetcher !== 'function') {
    throw Error('EXA_DEPENDENCIES_REQUIRED');
  }
  const principal = await deps.authenticate();
  if (typeof principal?.id !== 'string' || !principal.id.trim() ||
      typeof principal.tenantId !== 'string' || !principal.tenantId.trim()) throw Error('AUTH_REQUIRED');
  if (await deps.authorizePublicResearch(principal) !== true) throw Error('NOT_AUTHORIZED');
  const reservation = await deps.reserveBudget(principal, {provider:'exa',operation:'search',maxResults:LIMIT});
  if (typeof reservation?.id !== 'string' || !reservation.id.trim()) throw Error('BUDGET_BLOCKED');
  let response;
  try {
    response = await deps.fetcher(ENDPOINT, {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{'x-api-key':config.apiKey,'Content-Type':'application/json'},
      body:JSON.stringify({query:TOPICS[raw.topic],type:'auto',numResults:LIMIT,includeDomains:DOMAINS,moderation:true}),
    });
  } catch { throw Error('EXA_REQUEST_FAILED'); }
  if (!response?.ok) {
    try { await response?.body?.cancel(); } catch { /* never log upstream responses */ }
    throw Error('EXA_PROVIDER_FAILED');
  }
  let payload;
  try { payload = await boundedJson(response); } catch { throw Error('EXA_INVALID_RESPONSE'); }
  if (!Array.isArray(payload?.results)) throw Error('EXA_INVALID_RESPONSE');
  const retrievedAt = new Date().toISOString(), seen = new Set(), sources = [];
  for (const item of payload.results.slice(0,100)) {
    const url = normalizeCandidateUrl(item?.url);
    if (!url || !approvedHost(url) || seen.has(url)) continue;
    seen.add(url);
    sources.push({provider:'exa',url,retrievedAt,trust:'UNTRUSTED',verificationState:'UNKNOWN'});
    if (sources.length >= LIMIT) break;
  }
  return {provider:'exa',retrievedAt,authorizing:false,ideaMutation:false,reservationId:reservation.id,sources};
}
