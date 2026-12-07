import { EXA_PUBLIC_TOPICS, researchExaCandidates } from './exa-research.mjs';

const utcDay = () => new Date().toISOString().slice(0,10);
const BUDGET_OBJECT = 'global-exa-research-v1';

function allowedOwner(user, env) {
  return typeof user?.id === 'string' &&
    typeof env?.TT_EXA_OWNER_IDS === 'string' &&
    env.TT_EXA_OWNER_IDS.split(',').map(id=>id.trim()).filter(Boolean).includes(user.id);
}
function ready(env) {
  return env?.TT_EXA_ENABLED === 'true' &&
    typeof env.EXA_API_KEY === 'string' && Boolean(env.EXA_API_KEY.trim());
}
function boundBudget(env) {
  return typeof env?.FIRECRAWL_RESEARCH_BUDGET?.idFromName === 'function' &&
    typeof env.FIRECRAWL_RESEARCH_BUDGET?.get === 'function';
}
export function exaPilotStatus(verifiedUser, env) {
  const enabled = Boolean(ready(env) && allowedOwner(verifiedUser,env) && boundBudget(env));
  return {enabled,topics:enabled?[...EXA_PUBLIC_TOPICS]:[],requiresExplicitConsent:true};
}

// Single-account owner pilot, not a general multi-tenant connector. The only
// identity comes from the verified session; never send it to the provider.
export async function runExaResearchPilot(raw, verifiedUser, env, fetcher = globalThis.fetch) {
  if (!ready(env)) throw Error('EXA_DISABLED');
  if (!allowedOwner(verifiedUser,env)) throw Error('NOT_AUTHORIZED');
  if (!boundBudget(env)) throw Error('BUDGET_BLOCKED');
  const principal = {id:verifiedUser.id,tenantId:'owner:'+verifiedUser.id};
  return researchExaCandidates(raw,{enabled:true,apiKey:env.EXA_API_KEY},{
    authenticate:async()=>principal,
    authorizePublicResearch:async user=>user.id===principal.id && user.tenantId===principal.tenantId && allowedOwner(verifiedUser,env),
    reserveBudget:async (user,scope)=>{
      if(user.id!==principal.id || user.tenantId!==principal.tenantId ||
        scope?.provider!=='exa'||scope.operation!=='search'||scope.maxResults!==3) return null;
      try {
        const day=utcDay();
        const ns=env.FIRECRAWL_RESEARCH_BUDGET;
        // Same proven atomic class, separate global object and quota from Firecrawl.
        const response=await ns.get(ns.idFromName(BUDGET_OBJECT)).fetch(new Request('https://budget.internal/reserve',{method:'POST'}));
        if(response.status!==201) return null;
        const receipt=await response.json();
        return receipt?.id==='market-research:'+day ? {id:'exa:'+receipt.id} : null;
      } catch {return null;}
    },
    fetcher,
  });
}
