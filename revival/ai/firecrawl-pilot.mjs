import { researchMarketCandidates } from './firecrawl-research.mjs';

const TOPICS = Object.freeze({
  retail: 'public retail market trends and industry statistics',
  education: 'public education technology market trends and industry statistics',
  productivity: 'public productivity software market trends and industry statistics',
  entertainment: 'public entertainment market trends and industry statistics',
  accessibility: 'public accessibility technology market trends and industry statistics',
});
const utcDay = () => new Date().toISOString().slice(0, 10);

export class FirecrawlResearchBudget {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== '/reserve') {
      return new Response(null, {status: 404});
    }
    const day = utcDay();
    const claimed = await this.ctx.storage.transaction(async txn => {
      const previous = await txn.get('lastDay');
      if (typeof previous === 'string' && previous >= day) return false;
      await txn.put('lastDay', day);
      return true;
    });
    return claimed
      ? Response.json({id: 'market-research:' + day}, {status: 201})
      : new Response(null, {status: 409});
  }
}

// Called only by the authenticated same-origin Worker route. Never accepts
// free-text research, idea records, account identifiers or private context.
export async function runMarketResearchPilot(raw, verifiedUser, env, deps = {}) {
  if (env?.TT_FIRECRAWL_ENABLED !== 'true' || !env.FIRECRAWL_API_KEY?.trim()) {
    throw Error('RESEARCH_DISABLED');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).some(key => !['topic','consent'].includes(key)) ||
      raw.consent !== true || typeof raw.topic !== 'string' || !Object.hasOwn(TOPICS, raw.topic)) {
    throw Error('INVALID_RESEARCH_REQUEST');
  }
  const owners = String(env.TT_FIRECRAWL_OWNER_IDS || '').split(',').map(id => id.trim()).filter(Boolean);
  if (!verifiedUser?.id || !owners.includes(verifiedUser.id)) throw Error('NOT_AUTHORIZED');
  const namespace = env.FIRECRAWL_RESEARCH_BUDGET;
  if (!namespace) throw Error('BUDGET_BLOCKED');
  return researchMarketCandidates({publicQuery: TOPICS[raw.topic], consent: true},
    {enabled: true, apiKey: env.FIRECRAWL_API_KEY}, {
      authenticate: async () => verifiedUser,
      authorizePublicResearch: async principal => owners.includes(principal.id),
      reserveBudget: async () => {
        try {
          const day = utcDay();
          const stub = namespace.get(namespace.idFromName('global-market-research-v1'));
          const response = await stub.fetch(new Request('https://budget.internal/reserve', {method:'POST'}));
          if (response.status !== 201) return null;
          const receipt = await response.json();
          return receipt?.id === 'market-research:' + day ? receipt : null;
        } catch { return null; }
      },
      ...(deps.search ? {search: deps.search} : {}),
    });
}
