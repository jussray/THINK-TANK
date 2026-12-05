const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('assets/cloud-vault.js','utf8');

class Element {
  constructor(tag){this.tag=tag;this.children=[];this.hidden=false;this.disabled=false;this.textContent='';this.value='';}
  setAttribute(){}
  removeAttribute(){}
  append(...children){this.children.push(...children);if(this.tag==='select'&&!this.value)this.value=this.children[0]?.value||'';}
  replaceChildren(...children){this.children=[...children];this.textContent='';}
  addEventListener(_event,handler){this.click=handler;}
}
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
const walk=node=>[node,...node.children.flatMap(walk)];
async function harness({signedIn=true,exa=true,firecrawl=false,consent=true,payload,hold,holdAiStatus}={}){
  const root=new Element('root'),calls=[],prompts=[];
  const status=enabled=>({enabled,topics:['retail','unknown'],requiresExplicitConsent:true});
  vm.runInNewContext(source,{
    document:{getElementById:()=>root,createElement:tag=>new Element(tag)},
    ThinkTankStores:{LocalIdeaStore:class{}},ThinkTankContracts:{},
    confirm:message=>{prompts.push(message);return consent;},
    fetch:async(url,options)=>{
      calls.push({url,method:options.method,body:options.body});
      let data,code=200;
      if(url==='/api/auth/me'){if(!signedIn)code=401;data={service:'think-tank-auth-v1',user:{userId:'fixture',email:'fixture@example.test'}};}
      else if(url==='/api/ai/status'){if(holdAiStatus)await holdAiStatus;data={enabled:false};}
      else if(url==='/api/ideas')data={ideas:[]};
      else if(url==='/api/research/status')data=status(firecrawl);
      else if(url==='/api/research/exa/status')data=status(exa);
      else if(url==='/api/auth/logout')data={signedOut:true};
      else if(url==='/api/research/exa'||url==='/api/research/market'){
        if(hold)await hold;
        const provider=url.endsWith('/exa')?'exa':'firecrawl';
        data=payload||{provider,authorizing:false,ideaMutation:false,sources:[{provider,url:'https://www.census.gov/data',verificationState:'UNKNOWN',trust:'UNTRUSTED'}]};
      }else throw Error('unexpected route');
      return {ok:code===200,status:code,json:async()=>data};
    }
  });
  await settle();
  const find=text=>walk(root).find(node=>node.tag==='button'&&node.textContent===text);
  const posts=()=>calls.filter(c=>c.method==='POST'&&c.url.startsWith('/api/research/'));
  return {root,calls,prompts,find,posts};
}
test('signed out users do not query research capability',async()=>{
  const h=await harness({signedIn:false});
  assert.equal(h.find('Search Exa public sources'),undefined);
  assert.deepEqual(h.calls.map(c=>c.url),['/api/auth/me']);
});
test('disabled providers stay hidden and Exa requires explicit confirmation',async()=>{
  const h=await harness({exa:true,firecrawl:false,consent:false});
  assert.equal(h.find('Search Firecrawl public sources'),undefined);
  h.find('Search Exa public sources').click();
  await settle();
  assert.equal(h.posts().length,0);
  assert.match(h.prompts[0],/Exa/);
});
test('Exa and Firecrawl have independent fixed routes and send only catalog topic and consent',async()=>{
  const h=await harness({exa:true,firecrawl:true});
  h.find('Search Exa public sources').click();
  h.find('Search Firecrawl public sources').click();
  await settle();
  assert.deepEqual(h.posts().map(c=>[c.url,JSON.parse(c.body)]),[
    ['/api/research/exa',{topic:'retail',consent:true}],
    ['/api/research/market',{topic:'retail',consent:true}]
  ]);
  assert.ok(walk(h.root).some(n=>n.textContent.includes('UNKNOWN')));
});
test('unexpected provider evidence is rejected',async()=>{
  const h=await harness({payload:{provider:'exa',authorizing:true,ideaMutation:false,sources:[]}});
  h.find('Search Exa public sources').click();await settle();
  assert.ok(walk(h.root).some(n=>n.textContent==='Research not completed. No automatic retry.'));
});
test('pending research is not duplicated or restored after sign-out',async()=>{
  let release;const hold=new Promise(resolve=>{release=resolve;});
  const h=await harness({hold});
  const run=h.find('Search Exa public sources');
  run.click();run.click();
  assert.equal(h.posts().length,1);
  const pendingOutput=walk(h.root).find(n=>n.textContent==='Searching public sources…');
  assert.ok(pendingOutput,'pending result must exist before sign-out');
  h.find('Sign out of cloud').click();await settle();
  release();await settle();
  assert.equal(h.find('Search Exa public sources'),undefined);
  assert.ok(!walk(h.root).some(n=>n.textContent==='Unverified candidates · UNKNOWN · no idea changes saved'));
  assert.ok(!walk(h.root).some(n=>n.textContent==='Public source — https://www.census.gov/data'));
  assert.equal(pendingOutput.children.length,0,'late provider response must not update even the detached output');
});

test('completed public research actually renders the fixture before sign-out',async()=>{
  const h=await harness();
  h.find('Search Exa public sources').click();await settle();
  assert.ok(walk(h.root).some(n=>n.textContent==='Public source — https://www.census.gov/data'));
  h.find('Sign out of cloud').click();await settle();
  assert.ok(!walk(h.root).some(n=>n.textContent==='Public source — https://www.census.gov/data'));
});


test('sign-out while the vault is loading prevents late private and research requests',async()=>{
  let release;const holdAiStatus=new Promise(resolve=>{release=resolve;});
  const h=await harness({holdAiStatus});
  h.find('Sign out of cloud').click();await settle();
  release();await settle();
  assert.deepEqual(h.calls.map(c=>c.url),['/api/auth/me','/api/ai/status','/api/auth/logout']);
  assert.equal(h.find('Search Exa public sources'),undefined);
});
