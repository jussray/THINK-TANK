import test from 'node:test';
import assert from 'node:assert/strict';
import { researchMarketCandidates } from './firecrawl-research.mjs';

const request = {publicQuery:'public market trends for notebooks', consent:true};
const principal = {id:'verified-user'};
const config = {enabled:true,apiKey:'fixture'};
function deps(overrides={}) {
  const calls=[];
  return {calls, authenticate:async()=>{calls.push('auth');return principal;},
    authorizePublicResearch:async()=>{calls.push('authorize');return true;},
    reserveBudget:async()=>{calls.push('reserve');return {id:'reservation-1'};},
    search:async()=>{calls.push('search');return {provider:'firecrawl',authorizing:false,sources:[]};},
    ...overrides};
}
test('requires a verified principal and authorization before reserving credits',async()=>{
  const d=deps({authenticate:async()=>null});
  await assert.rejects(researchMarketCandidates(request,config,d),/AUTH_REQUIRED/);
  assert.deepEqual(d.calls,[]);
  const blocked=deps({authorizePublicResearch:async()=>false});
  await assert.rejects(researchMarketCandidates(request,config,blocked),/NOT_AUTHORIZED/);
  assert.deepEqual(blocked.calls,['auth']);
});
test('rejects private idea payload and requires explicit consent before provider access',async()=>{
  const d=deps();
  for(const r of [{...request,idea:{private:'secret'}},{...request,consent:false}])
    await assert.rejects(researchMarketCandidates(r,config,d),/INVALID_RESEARCH_REQUEST/);
  assert.deepEqual(d.calls,[]);
});
test('requires a budget reservation before search',async()=>{
  const d=deps({reserveBudget:async()=>null});
  await assert.rejects(researchMarketCandidates(request,config,d),/BUDGET_BLOCKED/);
  assert.deepEqual(d.calls,['auth','authorize']);
});
test('returns candidates without changing idea scores or authority',async()=>{
  const d=deps();
  const result=await researchMarketCandidates(request,config,d);
  assert.deepEqual(d.calls,['auth','authorize','reserve','search']);
  assert.equal(result.authorizing,false);
  assert.equal(result.reservationId,'reservation-1');
  assert.equal(result.ideaMutation,false);
});
test('disabled configuration makes no auth or budget calls',async()=>{
  const d=deps();
  await assert.rejects(researchMarketCandidates(request,{enabled:false},d),/RESEARCH_DISABLED/);
  assert.deepEqual(d.calls,[]);
});
