import test from 'node:test';
import assert from 'node:assert/strict';
import { researchExaCandidates } from './exa-research.mjs';
const raw = {topic:'retail',consent:true};
const config = {enabled:true,apiKey:'fixture-only'};
const principal = {id:'test-user',tenantId:'test-tenant'};
const deps = (overrides = {}) => ({
  authenticate:async()=>principal,
  authorizePublicResearch:async()=>true,
  reserveBudget:async()=>({id:'test-reservation'}),
  fetcher:async()=>Response.json({results:[]}),
  ...overrides,
});
test('disabled, unknown topic, missing consent and private fields make zero requests',async()=>{
  let calls=0;
  const d=deps({fetcher:async()=>{calls++;}});
  await assert.rejects(researchExaCandidates(raw,{...config,enabled:false},d),{message:'EXA_DISABLED'});
  for(const input of [{topic:'unlisted',consent:true},{topic:'retail',consent:false},{...raw,privateText:'fixture'}]) {
    await assert.rejects(researchExaCandidates(input,config,d),{message:'EXA_INVALID_REQUEST'});
  }
  assert.equal(calls,0);
});
test('verified tenant, permission and durable reservation precede every provider call',async()=>{
  let calls=0;
  const fetcher=async()=>{calls++;return Response.json({results:[]});};
  for(const [overrides,message] of [
    [{authenticate:async()=>null},'AUTH_REQUIRED'],
    [{authenticate:async()=>({id:'test-user'})},'AUTH_REQUIRED'],
    [{authorizePublicResearch:async()=>false},'NOT_AUTHORIZED'],
    [{reserveBudget:async()=>null},'BUDGET_BLOCKED'],
  ]) await assert.rejects(researchExaCandidates(raw,config,deps({...overrides,fetcher})),{message});
  assert.equal(calls,0);
});
test('fixed provider origin, scoped search and bounded non-authorizing source references',async()=>{
  const order=[];
  const result=await researchExaCandidates(raw,config,deps({
    reserveBudget:async(p,scope)=>{assert.deepEqual(p,principal);assert.deepEqual(scope,{provider:'exa',operation:'search',maxResults:3});order.push('reserve');return {id:'test-reservation'};},
    fetcher:async(url,options)=>{
      order.push('fetch');
      assert.equal(url,'https://api.exa.ai/search');
      assert.equal(options.redirect,'error');
      assert.equal(options.headers['x-api-key'],'fixture-only');
      const body=JSON.parse(options.body);
      assert.equal(body.numResults,3);
      assert.equal(body.moderation,true);
      assert.equal(body.contents,undefined);
      assert.deepEqual(body.includeDomains, ['census.gov','bls.gov','bea.gov','nsf.gov','ed.gov','ada.gov']);
      return Response.json({results:[
        {url:'https://www.census.gov/data',text:'untrusted text'},
        {url:'https://www.census.gov/data#duplicate'},
        {url:'https://census.gov.example.test/data'},
        {url:'http://census.gov/data'},
        {url:'https://www.bls.gov/data?token=fixture'},
        {url:'https://www.bls.gov/data'},
      ]});
    },
  }));
  assert.deepEqual(order,['reserve','fetch']);
  assert.equal(result.authorizing,false);
  assert.equal(result.ideaMutation,false);
  assert.deepEqual(result.sources.map(s=>s.url),['https://www.census.gov/data','https://www.bls.gov/data']);
  assert.ok(result.sources.every(s=>s.verificationState==='UNKNOWN'&&s.trust==='UNTRUSTED'&&!Object.hasOwn(s,'text')));
});
test('oversized or malformed response fails closed without retry',async()=>{
  let calls=0;
  for(const response of [new Response('x'.repeat(131073),{headers:{'Content-Type':'application/json'}}),Response.json({results:null})]) {
    await assert.rejects(researchExaCandidates(raw,config,deps({fetcher:async()=>{calls++;return response;}})),{message:'EXA_INVALID_RESPONSE'});
  }
  assert.equal(calls,2);
});
test('provider denial is sanitized and not retried',async()=>{
  let calls=0;
  await assert.rejects(researchExaCandidates(raw,config,deps({fetcher:async()=>{calls++;return Response.json({error:'fixture-only'},{status:429});}})),{message:'EXA_PROVIDER_FAILED'});
  assert.equal(calls,1);
});
