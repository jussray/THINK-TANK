import { searchPublicEvidence } from '../../tools/firecrawl/provider.mjs';

// Server-side integration seam only. Dependencies must be bound by the trusted
// host to verified session authentication, authorization and atomic durable
// budget reservations. Never construct them from a client request.
export async function researchMarketCandidates(raw, config, deps) {
  if (config?.enabled !== true || typeof config.apiKey !== 'string' || !config.apiKey.trim()) {
    throw new Error('RESEARCH_DISABLED');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).some(key=>!['publicQuery','consent'].includes(key)) ||
      raw.consent !== true || typeof raw.publicQuery !== 'string' ||
      !raw.publicQuery.trim() || raw.publicQuery.length > 500) {
    throw new Error('INVALID_RESEARCH_REQUEST');
  }
  if (typeof deps?.authenticate !== 'function' ||
      typeof deps.authorizePublicResearch !== 'function' ||
      typeof deps.reserveBudget !== 'function') throw new Error('RESEARCH_DEPENDENCIES_REQUIRED');
  const principal = await deps.authenticate();
  if (typeof principal?.id !== 'string' || !principal.id.trim()) throw new Error('AUTH_REQUIRED');
  if (await deps.authorizePublicResearch(principal) !== true) throw new Error('NOT_AUTHORIZED');
  // A reservation is consumed even when the provider outcome is uncertain.
  // The trusted budget store must enforce the actual provider credit schedule.
  const reservation = await deps.reserveBudget(principal, {provider:'firecrawl',operation:'search',maxResults:3});
  if (typeof reservation?.id !== 'string' || !reservation.id.trim()) throw new Error('BUDGET_BLOCKED');
  const search = deps.search ?? searchPublicEvidence;
  const result = await search({publicQuery:raw.publicQuery,approved:true,limit:3},config);
  return { ...result, authorizing:false, ideaMutation:false, reservationId:reservation.id };
}
