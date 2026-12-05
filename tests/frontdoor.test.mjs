import test from 'node:test';
import assert from 'node:assert/strict';
import frontdoor from '../worker/frontdoor.mjs';

const SITE = 'https://thinktank.jussco.company';
const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const IDEA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function billing(status='active'){
  return {fetch:async request=>{
    assert.equal(request.url,'https://jusspay.jussco.company/entitlements/thinktank');
    const token=request.headers.get('authorization');
    const userId=token==='Bearer goodA'?A:token==='Bearer goodB'?B:null;
    if(!userId)return new Response(null,{status:401});
    if(status==='unavailable')return new Response(null,{status:503});
    return Response.json({subject:'https://auth-example.supabase.co/auth/v1#'+(status==='wrong-user'?B:userId),
      product:status==='wrong-product'?'chief':'thinktank',entitlement:'thinktank.fixture_access',mode:'live',
      status:status==='inactive'?'inactive':'active',
      ...(status==='inactive'?{}:{paidThrough:status==='expired'?1:Math.floor(Date.now()/1000)+3600})});
  }};
}
const env = {
  THINK_TANK_ENTITLEMENT_CODE:'thinktank.fixture_access',
  JUSSPAY:billing(),
  SUPABASE_URL: 'https://auth-example.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_mock_only_sufficient_length',
  PUBLIC_ORIGIN: SITE,
  APP: { fetch: async r => new Response('<h1>' + new URL(r.url).pathname + '</h1>', { headers: { 'Content-Type':'text/html' } }) }
};
function req(path, method='GET', body, token='goodA', extra={}) {
  return new Request(SITE+path,{ method,
    headers:{...(method==='GET'?{}:{Origin:SITE,'Content-Type':'application/json','Sec-Fetch-Site':'same-origin'}),
      ...(token?{Cookie:'__Host-tt_access='+token}:{}), ...extra},
    body:body===undefined?undefined:JSON.stringify(body) });
}
const rec = (changes={}) => ({schemaVersion:'IdeaRecordV1',id:IDEA,idea:'Private idea',status:'interviewing',createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',answers:[],modules:{},scorecard:null,critique:'',pattern:'',versions:[],...changes});
async function withMock(fn) {
  const prev=globalThis.fetch; const rows=new Map();const calls=[];
  globalThis.fetch=async (raw,opt={})=>{
    const url=new URL(raw);const headers=new Headers(opt.headers||{});
    const access=headers.get('Authorization')?.split(' ')[1];
    const user=access==='goodA'?A:access==='goodB'?B:null;
    calls.push({method:opt.method,path:url.pathname,access});
    if(url.pathname==='/auth/v1/user') return user?Response.json({id:user,email:'confirmed@example.test',email_confirmed_at:'2026-01-01',identities:[{provider:'custom:chatgpt'},{provider:'google'}]}):Response.json({error:'denied'},{status:401});
    if(url.pathname==='/auth/v1/settings')return Response.json({external:{google:true,apple:false,'custom:chatgpt':true}});
    if(url.pathname==='/auth/v1/token' && url.searchParams.get('grant_type')==='pkce'){
      const payload=JSON.parse(opt.body);
      if(payload.auth_code !== 'fixture-code' || !/^[A-Za-z0-9_-]{43}$/.test(payload.code_verifier))return Response.json({error:'invalid code'},{status:400});
      return Response.json({access_token:'goodA',refresh_token:'refreshA',expires_in:1800});
    }
    if(url.pathname==='/auth/v1/signup')return Response.json({id:A});
    if(url.pathname==='/auth/v1/token' && url.searchParams.get('grant_type')==='password'){
      if(opt.body?.includes('invalid@example.test'))return Response.json({error:'invalid'},{status:400});
      return Response.json({access_token:'goodA',refresh_token:'refreshA',expires_in:1800});
    }
    if(url.pathname==='/auth/v1/token' && url.searchParams.get('grant_type')==='refresh_token')return Response.json({access_token:'goodA',refresh_token:'rotated',expires_in:1800});
    if(url.pathname==='/auth/v1/logout')return new Response(null,{status:204});
    if(url.pathname==='/rest/v1/think_tank_idea_records'){
      if(!user)return Response.json({error:'unauthenticated'},{status:401});
      const id=url.searchParams.get('id')?.slice(3);
      const data=[...rows.values()].filter(x=>x.owner_user_id===user && (!id||x.id===id));
      if(opt.method==='GET')return Response.json(data);
      if(opt.method==='POST'){
        const value=JSON.parse(opt.body);
        if(value.owner_user_id!==user)return Response.json({error:'RLS'},{status:403});
        if(rows.has(value.id))return Response.json({code:'23505'},{status:409});
        rows.set(value.id,value);return Response.json([value],{status:201});
      }
      if(opt.method==='PATCH'){
        const revision=Number(url.searchParams.get('revision')?.slice(3));
        if(!data.length||data[0].revision!==revision)return Response.json([]);
        const changed={...data[0],...JSON.parse(opt.body)};
        rows.set(changed.id,changed);return Response.json([changed]);
      }
    }
    throw new Error('Unexpected request in mock');
  };
  try {await fn({rows,calls});}finally{globalThis.fetch=prev;}
}

test('public entrance is public, with script-src self',async()=>{
  const response=await frontdoor.fetch(req('/'),env);
  assert.equal(response.status,200);
  assert.match(await response.text(),/landing/);
  assert.match(response.headers.get('Content-Security-Policy'),/script-src 'self'/);
});
test('unconfigured account API fails closed',async()=>{
  const response=await frontdoor.fetch(req('/api/auth/me'),{APP:env.APP});
  assert.equal(response.status,503);
});
test('signup rejects weak password and cross-site attempts',async()=>withMock(async({calls})=>{
  const cross=await frontdoor.fetch(req('/api/auth/signup','POST',{email:'a@example.test',password:'longpassword123'},null,{Origin:'https://evil.example'}),env);
  assert.equal(cross.status,403);
  const weak=await frontdoor.fetch(req('/api/auth/signup','POST',{email:'a@example.test',password:'short'},null),env);
  assert.equal(weak.status,400);
  assert.equal(calls.length,0);
  const good=await frontdoor.fetch(req('/api/auth/signup','POST',{email:'a@example.test',password:'longpassword123'},null),env);
  assert.equal(good.status,202);
  assert.equal(good.headers.get('set-cookie'),null);
}));
test('login has verified HttpOnly cookies but no tokens in JSON',async()=>withMock(async()=>{
  const good=await frontdoor.fetch(req('/api/auth/login','POST',{email:'a@example.test',password:'longpassword123'},null),env);
  assert.equal(good.status,200);
  assert.match(good.headers.get('set-cookie'),/__Host-tt_access/);
  assert.match(good.headers.get('set-cookie'),/HttpOnly/);
  assert.doesNotMatch(JSON.stringify(await good.json()),/goodA|refreshA/);
  const wrong=await frontdoor.fetch(req('/api/auth/login','POST',{email:'invalid@example.test',password:'longpassword123'},null),env);
  assert.equal(wrong.status,401);
}));
test('anonymous sessions cannot list or write private ideas',async()=>withMock(async()=>{
  const a=await frontdoor.fetch(req('/api/ideas','GET',undefined,null),env);
  const b=await frontdoor.fetch(req('/api/ideas','POST',{record:rec()},null),env);
  assert.equal(a.status,401);assert.equal(b.status,401);
}));
test('one user cannot read another user idea or overwrite it',async()=>withMock(async({rows})=>{
  const created=await frontdoor.fetch(req('/api/ideas','POST',{record:rec(),owner_user_id:B}),env);
  assert.equal(created.status,201);
  assert.equal(rows.get(IDEA).owner_user_id,A);
  const owner=await frontdoor.fetch(req('/api/ideas/'+IDEA),env);
  assert.equal(owner.status,200);
  const foreign=await frontdoor.fetch(req('/api/ideas/'+IDEA,'GET',undefined,'goodB'),env);
  assert.equal(foreign.status,404);
  const modified=await frontdoor.fetch(req('/api/ideas/'+IDEA,'PUT',{record:rec({idea:'Revised'}),expectedRevision:1}),env);
  assert.equal(modified.status,200);
  assert.equal((await modified.json()).revision,2);
  const stale=await frontdoor.fetch(req('/api/ideas/'+IDEA,'PUT',{record:rec({idea:'Stale'}),expectedRevision:1}),env);
  assert.equal(stale.status,409);
  const attacker=await frontdoor.fetch(req('/api/ideas/'+IDEA,'PUT',{record:rec({idea:'Stolen'}),expectedRevision:2},'goodB'),env);
  assert.equal(attacker.status,409);
  assert.equal(rows.get(IDEA).record.idea,'Revised');
}));
test('refresh rotates cookies and logout clears local session cookies',async()=>withMock(async()=>{
  const me=await frontdoor.fetch(req('/api/auth/me','GET',undefined,'expired',{Cookie:'__Host-tt_access=expired; __Host-tt_refresh=refreshA'}),env);
  assert.equal(me.status,200);
  assert.match(me.headers.get('set-cookie'),/rotated/);
  const out=await frontdoor.fetch(req('/api/auth/logout','POST',{},'goodA'),env);
  assert.equal(out.status,200);
  assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
}));
test('oversized or malformed idea payload cannot write',async()=>withMock(async({rows})=>{
  const big=await frontdoor.fetch(req('/api/ideas','POST',{record:rec({idea:'x'.repeat(1100000)})}),env);
  assert.equal(big.status,413);
  const malformed=await frontdoor.fetch(req('/api/ideas','POST',{record:{idea:'No UUID'}}),env);
  assert.equal(malformed.status,400);
  assert.equal(rows.size,0);
}));

test('anonymous visitors can open welcome and account pages, but cannot fetch workspace or app code',async()=>{
  for(const path of ['/','/landing.html','/signin.html','/create-account.html','/assets/auth-entry.js']) {
    assert.equal((await frontdoor.fetch(req(path,'GET',undefined,null),env)).status,200,path);
  }
  for(const path of ['/index.html','/index','/app','/workspace','/workspace.html','/onboarding.html','/workspace/','/%77orkspace.html']) {
    const r=await frontdoor.fetch(req(path,'GET',undefined,null),env);
    assert.equal(r.status,303,path); assert.equal(r.headers.get('location'),'/signin.html');
    assert.match(r.headers.get('cache-control'),/no-store/);
  }
  for(const path of ['/app/index-page.js','/assets/cloud-vault.js','/assets/cinematic-app.css']) {
    const r=await frontdoor.fetch(req(path,'GET',undefined,null),env);
    assert.equal(r.status,401,path);
  }
});
test('workspace requires a verified session and cannot be cached or indexed',async()=>withMock(async()=>{
  const good=await frontdoor.fetch(req('/workspace.html'),env);
  assert.equal(good.status,200); assert.match(await good.text(),/workspace/);
  assert.match(good.headers.get('cache-control'),/no-store/);
  assert.match(good.headers.get('x-robots-tag'),/noindex/);
  const bad=await frontdoor.fetch(req('/workspace.html','GET',undefined,'forged'),env);
  assert.equal(bad.status,303);
  const down=await frontdoor.fetch(req('/workspace.html'),{APP:env.APP});
  assert.equal(down.status,503);
}));
test('workspace session refresh propagates rotated cookies',async()=>withMock(async()=>{
  const r=await frontdoor.fetch(req('/workspace.html','GET',undefined,'expired',{Cookie:'__Host-tt_access=expired; __Host-tt_refresh=refreshA'}),env);
  assert.equal(r.status,200); assert.match(r.headers.get('set-cookie'),/rotated/);
}));

test('vault rejects malformed record shapes before any write',async()=>withMock(async({rows,calls})=>{
  for(const record of [rec({answers:'invalid'}),rec({status:'invented'}),rec({versions:[{}]}),rec({scorecard:{total:99}})]){
    const response=await frontdoor.fetch(req('/api/ideas','POST',{record}),env);
    assert.equal(response.status,400);
  }
  assert.equal(rows.size,0);
  assert.equal(calls.filter(c=>c.path==='/rest/v1/think_tank_idea_records').length,0);
  const created=await frontdoor.fetch(req('/api/ideas','POST',{record:rec({capabilities:{'agent.run':true}})}),env);
  assert.equal(created.status,201);
  assert.equal(Object.hasOwn(rows.get(IDEA).record,'capabilities'),false);
  const changed=await frontdoor.fetch(req('/api/ideas/'+IDEA,'PUT',{record:rec({answers:[{}]}),expectedRevision:1}),env);
  assert.equal(changed.status,400);
  assert.equal(rows.get(IDEA).revision,1);
}));

test('public guide artwork is available without exposing app code or private workspace',async()=>{
  for(const name of ['critic','score','synth','match']){
    const response=await frontdoor.fetch(req('/assets/orb-'+name+'.jpg','GET',undefined,null),env);
    assert.equal(response.status,200);
  }
  assert.equal((await frontdoor.fetch(req('/app/index-page.js','GET',undefined,null),env)).status,401);
  assert.equal((await frontdoor.fetch(req('/workspace.html','GET',undefined,null),env)).status,303);
});

test('credential-bearing Supabase requests reject redirects rather than follow them',async()=>{
  const previous=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(raw,options={})=>{
    calls.push({url:String(raw),redirect:options.redirect});
    if(options.redirect==='error')throw new TypeError('redirect refused');
    return Response.json({id:A,email_confirmed_at:'2026-01-01'});
  };
  try{
    const response=await frontdoor.fetch(req('/api/auth/me'),env);
    assert.equal(response.status,503);
    assert.deepEqual(calls,[{url:env.SUPABASE_URL+'/auth/v1/user',redirect:'error'}]);
    assert.equal(response.headers.get('set-cookie'),null);
  }finally{globalThis.fetch=previous;}
});


test('social providers fail closed and honor upstream provider settings', async()=>withMock(async({calls})=>{
  const disabled=await frontdoor.fetch(req('/api/auth/providers','GET',undefined,null),env);
  assert.deepEqual(await disabled.json(),{providers:[]});
  assert.equal(calls.length,0);
  const active={...env,THINK_TANK_GOOGLE_AUTH_ENABLED:'true',THINK_TANK_APPLE_AUTH_ENABLED:'true'};
  const available=await frontdoor.fetch(req('/api/auth/providers','GET',undefined,null),active);
  assert.deepEqual(await available.json(),{providers:['google']});
  for(const body of [{provider:'apple',accountConsent:true},{provider:'google',accountConsent:false},{provider:'constructor',accountConsent:true}]){
    const blocked=await frontdoor.fetch(req('/api/auth/oauth/start','POST',body,null),active);
    assert.equal(blocked.status,400);
    assert.equal(blocked.headers.get('set-cookie'),null);
  }
  const cross=await frontdoor.fetch(req('/api/auth/oauth/start','POST',{provider:'google',accountConsent:true},null,{Origin:'https://evil.example'}),active);
  assert.equal(cross.status,403);
}));

test('ChatGPT sign-in requires explicit provider readiness and consent', async()=>withMock(async()=>{
  const disabled=await frontdoor.fetch(req('/api/auth/providers','GET',undefined,null),env);
  assert.deepEqual(await disabled.json(),{providers:[]});
  const active={...env,THINK_TANK_CHATGPT_AUTH_ENABLED:'true'};
  const available=await frontdoor.fetch(req('/api/auth/providers','GET',undefined,null),active);
  assert.deepEqual(await available.json(),{providers:['chatgpt']});
  const blocked=await frontdoor.fetch(req('/api/auth/oauth/start','POST',{provider:'chatgpt',accountConsent:false},null),active);
  assert.equal(blocked.status,400);
  const started=await frontdoor.fetch(req('/api/auth/oauth/start','POST',{provider:'chatgpt',accountConsent:true},null),active);
  assert.equal(started.status,200);
  const target=new URL((await started.json()).url);
  assert.equal(target.origin,env.SUPABASE_URL);
  assert.equal(target.searchParams.get('provider'),'custom:chatgpt');
  const pending=started.headers.get('set-cookie').split(';')[0];
  const response=await frontdoor.fetch(req('/api/auth/oauth/callback?code=fixture-code','GET',undefined,null,{Cookie:pending}),active);
  assert.equal(response.headers.get('location'),'/workspace.html');
  assert.match(response.headers.get('set-cookie'),/__Host-tt_access=goodA/);
}));
test('ChatGPT callback rejects an account with no matching provider identity',async()=>withMock(async()=>{
  const active={...env,THINK_TANK_CHATGPT_AUTH_ENABLED:'true'};
  const started=await frontdoor.fetch(req('/api/auth/oauth/start','POST',{provider:'chatgpt',accountConsent:true},null),active);
  const pending=started.headers.get('set-cookie').split(';')[0];
  const original=globalThis.fetch;
  try{
    for(const identities of [undefined,[],[{provider:'google'}]]){
      globalThis.fetch=async(raw,options)=>{
        if(new URL(raw).pathname==='/auth/v1/user')return Response.json({id:A,email:'confirmed@example.test',email_confirmed_at:'2026-01-01',identities});
        return original(raw,options);
      };
      const response=await frontdoor.fetch(req('/api/auth/oauth/callback?code=fixture-code','GET',undefined,null,{Cookie:pending}),active);
      assert.equal(response.headers.get('location'),'/signin.html?social=unavailable');
      assert.doesNotMatch(response.headers.get('set-cookie'),/__Host-tt_access=/);
    }
  }finally{globalThis.fetch=original;}
}));
test('ChatGPT callback denies a provider disabled after sign-in begins',async()=>withMock(async({calls})=>{
  const active={...env,THINK_TANK_CHATGPT_AUTH_ENABLED:'true'};
  const started=await frontdoor.fetch(req('/api/auth/oauth/start','POST',{provider:'chatgpt',accountConsent:true},null),active);
  assert.equal(started.status,200);
  const pending=started.headers.get('set-cookie').split(';')[0];
  const original=globalThis.fetch;
  let exchanges=0;
  globalThis.fetch=async(raw,options)=>{
    const url=new URL(raw);
    if(url.pathname==='/auth/v1/settings')return Response.json({external:{'custom:chatgpt':false}});
    if(url.pathname==='/auth/v1/token')exchanges++;
    return original(raw,options);
  };
  try {
    const denied=await frontdoor.fetch(req('/api/auth/oauth/callback?code=fixture-code','GET',undefined,null,{Cookie:pending}),active);
    assert.equal(denied.status,303);
    assert.equal(denied.headers.get('location'),'/signin.html?social=unavailable');
    assert.doesNotMatch(denied.headers.get('set-cookie'),/__Host-tt_access/);
    assert.equal(exchanges,0);
    assert.equal(calls.filter(c=>c.path==='/auth/v1/token').length,0);
  } finally {globalThis.fetch=original;}
}));

test('ChatGPT provider remains hidden without upstream enablement',async()=>{
  const previous=globalThis.fetch;
  try {
    globalThis.fetch=async()=>Response.json({external:{google:true}});
    const response=await frontdoor.fetch(req('/api/auth/providers','GET',undefined,null),{...env,THINK_TANK_CHATGPT_AUTH_ENABLED:'true'});
    assert.deepEqual(await response.json(),{providers:[]});
  } finally {globalThis.fetch=previous;}
});

test('social PKCE callback exchanges only browser-bound codes and returns verified HttpOnly session',async()=>withMock(async({calls})=>{
  const active={...env,THINK_TANK_GOOGLE_AUTH_ENABLED:'true'};
  const started=await frontdoor.fetch(req('/api/auth/oauth/start','POST',{provider:'google',accountConsent:true},null),active);
  assert.equal(started.status,200);
  const redirect=new URL((await started.json()).url);
  assert.equal(redirect.origin,env.SUPABASE_URL);
  assert.equal(redirect.pathname,'/auth/v1/authorize');
  assert.equal(redirect.searchParams.get('provider'),'google');
  assert.equal(redirect.searchParams.get('redirect_to'),SITE+'/api/auth/oauth/callback');
  assert.equal(redirect.searchParams.get('code_challenge_method'),'s256');
  const cookie=started.headers.get('set-cookie');
  assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/);
  const pending=cookie.split(';')[0];
  const verifier=pending.split('.')[1];
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
  assert.equal(redirect.searchParams.get('code_challenge'),Buffer.from(hash).toString('base64url'));
  const missing=await frontdoor.fetch(req('/api/auth/oauth/callback?code=fixture-code','GET',undefined,null),active);
  assert.equal(missing.status,303);
  assert.equal(missing.headers.get('location'),'/signin.html?social=unavailable');
  assert.equal(calls.filter(c=>c.path==='/auth/v1/token').length,0);
  const invalid=await frontdoor.fetch(req('/api/auth/oauth/callback?code=bad','GET',undefined,null,{Cookie:pending}),active);
  assert.equal(invalid.headers.get('location'),'/signin.html?social=unavailable');
  assert.doesNotMatch(invalid.headers.get('set-cookie'),/__Host-tt_access/);
  const ok=await frontdoor.fetch(req('/api/auth/oauth/callback?code=fixture-code','GET',undefined,null,{Cookie:pending}),active);
  assert.equal(ok.status,303);
  assert.equal(ok.headers.get('location'),'/workspace.html');
  assert.match(ok.headers.get('set-cookie'),/__Host-tt_access=goodA/);
  assert.match(ok.headers.get('set-cookie'),/__Host-tt_oauth=; Path=\/; Max-Age=0/);
  assert.equal(await ok.text(),'');
}));


test('upstream auth outage preserves cookies and fails closed', async()=>{
  const previous=globalThis.fetch;
  try {
    for(const status of [429,503]) {
      globalThis.fetch=async()=>Response.json({error:'temporary failure'},{status});
      for(const path of ['/api/auth/me','/workspace.html']) {
        const r=await frontdoor.fetch(req(path),env);
        assert.equal(r.status,503,path);
        assert.equal(r.headers.get('set-cookie'),null,path);
        assert.match(r.headers.get('cache-control'),/no-store/);
      }
    }
  } finally {globalThis.fetch=previous;}
});
test('transient refresh failure preserves cookies without opening workspace', async()=>{
  const previous=globalThis.fetch;
  try {
    for(const status of [429,503]) {
      globalThis.fetch=async raw=>{
        const url=new URL(raw);
        if(url.pathname==='/auth/v1/user')return Response.json({error:'expired'},{status:401});
        assert.equal(url.searchParams.get('grant_type'),'refresh_token');
        return Response.json({error:'temporary failure'},{status});
      };
      const r=await frontdoor.fetch(req('/workspace.html','GET',undefined,'expired',{Cookie:'__Host-tt_access=expired; __Host-tt_refresh=refreshA'}),env);
      assert.equal(r.status,503);
      assert.equal(r.headers.get('set-cookie'),null);
      assert.match(r.headers.get('cache-control'),/no-store/);
    }
  } finally {globalThis.fetch=previous;}
});

test('paid product access is separate from identity and checked before workspace or idea storage',async()=>withMock(async({calls,rows})=>{
  for(const [status,expected] of [['inactive',402],['expired',402],['wrong-user',503],['wrong-product',503],['unavailable',503]]){
    const e={...env,JUSSPAY:billing(status)};
    assert.equal((await frontdoor.fetch(req('/api/auth/me'),e)).status,200);
    assert.equal((await frontdoor.fetch(req('/workspace.html'),e)).status,expected);
    assert.equal((await frontdoor.fetch(req('/api/ideas','POST',{record:rec()}),e)).status,expected);
    assert.equal(rows.size,0);
    assert.ok(!calls.some(x=>x.path.startsWith('/rest/')));
  }
  assert.equal((await frontdoor.fetch(req('/workspace.html'),{...env,JUSSPAY:undefined})).status,503);
  assert.equal((await frontdoor.fetch(req('/workspace.html'),env)).status,200);
}));
