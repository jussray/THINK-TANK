import test from 'node:test';
import assert from 'node:assert/strict';
import frontdoor from '../worker/frontdoor.mjs';
import { AiReceipts } from '../worker/ai-receipts.mjs';
function receiptBinding(){const map=new Map();const storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async fn=>fn(storage)};const object=new AiReceipts({storage});return {idFromName:id=>id,get:()=>object};}
import { MODULE_NAMES } from '../revival/ai/synthesis-engine.mjs';

const SITE='https://thinktank.jussco.company';
const OWNER='11111111-1111-4111-8111-111111111111';
const STRANGER='22222222-2222-4222-8222-222222222222';
const IDEA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ideaRecord={
  schemaVersion:'IdeaRecordV1', id:IDEA, idea:'A founder interview that preserves decisions',
  updatedAt:'2026-11-25T01:00:00.000Z',
  answers:[{question:'Who needs this?',answer:'First-time founders who struggle with focus.'}]
};
const draft=JSON.stringify({modules:Object.fromEntries(MODULE_NAMES.map(name=>[name,name+': unverified founder hypothesis']))});
function env(extra={}) {
  return {
    SUPABASE_URL:'https://auth-example.supabase.co',
    SUPABASE_PUBLISHABLE_KEY:'sb_publishable_mock_only_sufficient_length',
    PUBLIC_ORIGIN:SITE,
    THINK_TANK_ENTITLEMENT_CODE:'thinktank.fixture_access',
    JUSSPAY:{fetch:async request=>{
      const token=request.headers.get('authorization');
      const id=token==='Bearer owner'?OWNER:token==='Bearer stranger'?STRANGER:null;
      return id?Response.json({subject:'https://auth-example.supabase.co/auth/v1#'+id,product:'thinktank',entitlement:'thinktank.fixture_access',mode:'live',status:'active',paidThrough:Math.floor(Date.now()/1000)+3600}):new Response(null,{status:401});
    }},
    THINK_TANK_AI_ENABLED:'true',
    ANTHROPIC_API_KEY:'test-placeholder-only',
    THINK_TANK_AI_MODEL:'test-model',
    THINK_TANK_AI_OWNER_USER_ID:OWNER,
    AI_RATE_LIMIT:{limit:async()=>({success:true})},
    AI_RECEIPTS:receiptBinding(), THINK_TANK_AI_DAILY_MAX:'5',
    APP:{fetch:async()=>new Response('public asset')},
    ...extra
  };
}
function request(path,body,{user='owner',origin=SITE}={}) {
  return new Request(SITE+path,{
    method:'POST',
    headers:{'Content-Type':'application/json','Origin':origin,'Sec-Fetch-Site':origin===SITE?'same-origin':'cross-site',
      ...(user?{'Cookie':'__Host-tt_access='+user}:{})},
    body:JSON.stringify(body)
  });
}
async function fakeUpstream(work) {
  const prev=globalThis.fetch;
  const outbound=[];
  globalThis.fetch=async(url,options={})=>{
    const dest=new URL(url);
    outbound.push({path:dest.pathname,host:dest.host,body:options.body});
    if(dest.pathname==='/auth/v1/user') {
      const token=new Headers(options.headers).get('Authorization')?.split(' ')[1];
      const id=token==='owner'?OWNER:token==='stranger'?STRANGER:null;
      return id?Response.json({id,email_confirmed_at:'2026-01-01',email:'founder@example.test'}):Response.json({}, {status:401});
    }
    if(dest.pathname==='/rest/v1/think_tank_idea_records') {
      const id=dest.searchParams.get('id');
      const owner=dest.searchParams.get('owner_user_id');
      const ok=id==='eq.'+IDEA && owner==='eq.'+OWNER;
      return Response.json(ok?[{id:IDEA,owner_user_id:OWNER,record:ideaRecord,revision:2}]:[]);
    }
    if(dest.host==='api.anthropic.com') {
      const sent=JSON.parse(options.body);
      return Response.json({content:[{type:'text',text:sent.max_tokens>1000?draft:'What specific outcome would those founders pay for?'}]});
    }
    throw new Error('Unexpected outbound request');
  };
  try {await work(outbound);} finally {globalThis.fetch=prev;}
}
const input={ideaId:IDEA,expectedRevision:2,externalAIConsent:true};
function providerCalls(outbound){return outbound.filter(x=>x.host==='api.anthropic.com')}

test('no AI capability or provider request unless enabled and configured',async()=>fakeUpstream(async calls=>{
  const response=await frontdoor.fetch(request('/api/ai/interview',input),env({THINK_TANK_AI_ENABLED:'false'}));
  assert.equal(response.status,503);
  assert.equal(providerCalls(calls).length,0);
}));
test('no AI without authenticated founder and same-origin consent',async()=>fakeUpstream(async calls=>{
  const anonymous=await frontdoor.fetch(request('/api/ai/interview',input,{user:null}),env());
  const noConsent=await frontdoor.fetch(request('/api/ai/interview',{ideaId:IDEA,externalAIConsent:false}),env());
  const cross=await frontdoor.fetch(request('/api/ai/interview',input,{origin:'https://attacker.example'}),env());
  assert.equal(anonymous.status,401);
  assert.equal(noConsent.status,403);
  assert.equal(cross.status,403);
  assert.equal(providerCalls(calls).length,0);
}));
test('AI requires an owner-scoped server-side stored idea, never client content',async()=>fakeUpstream(async calls=>{
  const foreign=await frontdoor.fetch(request('/api/ai/interview',input,{user:'stranger'}),env());
  const invalid=await frontdoor.fetch(request('/api/ai/interview',{...input,ideaId:'not-valid'}),env());
  assert.equal(foreign.status,403);
  assert.equal(invalid.status,400);
  assert.equal(providerCalls(calls).length,0);
}));
test('AI is owner-only until paid entitlements have been verified',async()=>fakeUpstream(async calls=>{
  const disabled=await frontdoor.fetch(request('/api/ai/interview',input),env({THINK_TANK_AI_OWNER_USER_ID:undefined}));
  const other=await frontdoor.fetch(request('/api/ai/interview',input,{user:'stranger'}),env());
  assert.equal(disabled.status,503);
  assert.equal(other.status,403);
  assert.equal(providerCalls(calls).length,0);
}));
test('missing or exhausted rate-limit binding blocks external AI cost',async()=>fakeUpstream(async calls=>{
  const absent=await frontdoor.fetch(request('/api/ai/interview',input),env({AI_RATE_LIMIT:null}));
  const exhausted=await frontdoor.fetch(request('/api/ai/interview',input),env({AI_RATE_LIMIT:{limit:async()=>({success:false})}}));
  assert.equal(absent.status,503);
  assert.equal(exhausted.status,429);
  assert.equal(providerCalls(calls).length,0);
}));
test('authorized interview returns one unverified question without writing records',async()=>fakeUpstream(async calls=>{
  const response=await frontdoor.fetch(request('/api/ai/interview',input),env());
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.ideaId,IDEA);
  assert.equal(body.question,'What specific outcome would those founders pay for?');
  assert.equal(body.source,'provider-generated-unverified');
  assert.equal(providerCalls(calls).length,1);
  const modelInput=JSON.parse(providerCalls(calls)[0].body);
  assert.ok(JSON.stringify(modelInput).includes('First-time founders'));
  assert.ok(!JSON.stringify(modelInput).includes('test-placeholder-only'));
}));
test('authorized synthesis returns only reviewable draft modules; no automatic writes',async()=>fakeUpstream(async calls=>{
  const response=await frontdoor.fetch(request('/api/ai/synthesize',input),env());
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.status,'pending-founder-review');
  assert.deepEqual(Object.keys(body.modules),MODULE_NAMES);
  assert.equal(body.ideaId,IDEA);
  assert.equal(providerCalls(calls).length,1);
  assert.ok(JSON.parse(providerCalls(calls)[0].body).max_tokens>=3000);
  assert.equal(calls.filter(x=>x.path==='/rest/v1/think_tank_idea_records'&&x.body!==undefined).length,0);
}));

test('AI status is authenticated and hides unavailable founder-only functionality',async()=>fakeUpstream(async calls=>{
  const ownerRequest=new Request(SITE+'/api/ai/status',{headers:{Cookie:'__Host-tt_access=owner'}});
  const strangerRequest=new Request(SITE+'/api/ai/status',{headers:{Cookie:'__Host-tt_access=stranger'}});
  const missingRequest=new Request(SITE+'/api/ai/status');
  const owner=await frontdoor.fetch(ownerRequest,env());
  const stranger=await frontdoor.fetch(strangerRequest,env());
  const missing=await frontdoor.fetch(missingRequest,env());
  assert.equal(owner.status,200);
  assert.equal((await owner.json()).enabled,true);
  assert.equal((await stranger.json()).enabled,false);
  assert.equal(missing.status,401);
  assert.equal(providerCalls(calls).length,0);
}));

test('Cloudflare AI limiter binding is explicit and bounded',async()=>{
  const fs=await import('node:fs');
  const json=JSON.parse(fs.readFileSync('wrangler.frontdoor.jsonc','utf8'));
  const binding=json.ratelimits?.find(x=>x.name==='AI_RATE_LIMIT');
  assert.ok(binding);
  assert.equal(binding.simple.period,60);
  assert.ok(binding.simple.limit<=5);
});

test('a rejected limiter remains inside the API error boundary with no model call',async()=>fakeUpstream(async calls=>{
  const unavailable=env({AI_RATE_LIMIT:{limit:async()=>{throw new Error('private fixture detail');}}});
  const response=await frontdoor.fetch(request('/api/ai/interview',input),unavailable);
  assert.equal(response.status,503);
  const body=await response.json();
  assert.ok(body.error);
  assert.ok(!JSON.stringify(body).includes('private fixture detail'));
  assert.equal(providerCalls(calls).length,0);
}));

test('external disclosure requires consent to the exact saved revision',async()=>fakeUpstream(async calls=>{
  for(const path of ['/api/ai/interview','/api/ai/synthesize']){
    const missing=await frontdoor.fetch(request(path,{ideaId:IDEA,externalAIConsent:true}),env());
    assert.equal(missing.status,400);
    const stale=await frontdoor.fetch(request(path,{...input,expectedRevision:1}),env());
    assert.equal(stale.status,409);
  }
  assert.equal(providerCalls(calls).length,0);
}));

 test('missing durable budget blocks provider call and status',async()=>fakeUpstream(async calls=>{
  const disabled=env({AI_RECEIPTS:undefined});
  const response=await frontdoor.fetch(request('/api/ai/interview',input),disabled);
  assert.equal(response.status,503);
  const status=await frontdoor.fetch(new Request(SITE+'/api/ai/status',{headers:{Cookie:'__Host-tt_access=owner'}}),disabled);
  assert.equal((await status.json()).enabled,false);
  assert.equal(providerCalls(calls).length,0);
}));
test('exact revision request is reserved once and returns a non-authorizing receipt',async()=>fakeUpstream(async calls=>{
  const configured=env();
  const first=await frontdoor.fetch(request('/api/ai/interview',input),configured);
  assert.equal(first.status,200);
  const {executionReceipt}=await first.json();
  assert.equal(executionReceipt.status,'completed');
  assert.equal(executionReceipt.executionAuthority,false);
  assert.equal(executionReceipt.revision,2);
  const duplicate=await frontdoor.fetch(request('/api/ai/interview',input),configured);
  assert.equal(duplicate.status,409);
  assert.equal(providerCalls(calls).length,1);
}));

test('credential-shaped input is refused before any model call or budget reservation',async()=>fakeUpstream(async calls=>{
  let reservations=0;
  const configured=env({AI_RECEIPTS:{idFromName:id=>id,get:()=>({fetch:async()=>{reservations++;throw Error('Unexpected reservation');}})}});
  const original=ideaRecord.answers[0].answer;
  try {
    ideaRecord.answers[0].answer='password: synthetic-fixture-only';
    for(const path of ['/api/ai/interview','/api/ai/synthesize']){
      const result=await frontdoor.fetch(request(path,input),configured);
      assert.equal(result.status,422);
      assert.ok(!JSON.stringify(await result.json()).includes('synthetic-fixture-only'));
    }
    ideaRecord.answers[0].answer=original;
    const result=await frontdoor.fetch(request('/api/ai/interview',{...input,answer:'Authorization: Bearer syntheticfixturetokenonly'}),configured);
    assert.equal(result.status,422);
    ideaRecord.answers[0].answer='x'.repeat(8001);
    assert.equal((await frontdoor.fetch(request('/api/ai/interview',input),configured)).status,422);
    assert.equal(providerCalls(calls).length,0);
    assert.equal(reservations,0);
  } finally {ideaRecord.answers[0].answer=original;}
}));

 test('owner can recover a receipt without another model call even when AI is disabled',async()=>fakeUpstream(async calls=>{
  const configured=env();
  const first=await frontdoor.fetch(request('/api/ai/interview',input),configured);
  assert.equal(first.status,200);
  const {executionReceipt}=await first.json();
  const lookup={ideaId:IDEA,expectedRevision:2,action:'interview'};
  const recovered=await frontdoor.fetch(request('/api/ai/receipt',lookup),{...configured,THINK_TANK_AI_ENABLED:'false'});
  assert.equal(recovered.status,200);
  assert.deepEqual((await recovered.json()).executionReceipt,executionReceipt);
  assert.equal((await frontdoor.fetch(request('/api/ai/receipt',lookup,{user:'stranger'}),configured)).status,404);
  assert.equal((await frontdoor.fetch(request('/api/ai/receipt',lookup,{user:null}),configured)).status,401);
  assert.equal((await frontdoor.fetch(request('/api/ai/receipt',lookup,{origin:'https://attacker.example'}),configured)).status,403);
  assert.equal((await frontdoor.fetch(request('/api/ai/receipt',{...lookup,expectedRevision:3}),configured)).status,404);
  assert.equal(providerCalls(calls).length,1);
}));
