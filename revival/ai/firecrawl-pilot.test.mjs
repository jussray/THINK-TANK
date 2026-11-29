import test from 'node:test';
import assert from 'node:assert/strict';
import { FirecrawlResearchBudget, runMarketResearchPilot } from './firecrawl-pilot.mjs';

const user = {id:'fixture-owner'};
const env = {TT_FIRECRAWL_ENABLED:'true',TT_FIRECRAWL_OWNER_IDS:'fixture-owner',FIRECRAWL_API_KEY:'fixture'};
test('pilot rejects private input, nonowners and disabled access without calling provider',async()=>{
  let calls=0;
  const search=async()=>{calls++;throw Error('unexpected');};
  for(const [body,who,config] of [
    [{topic:'retail',consent:true,idea:'private'},user,env],
    [{topic:'private free text',consent:true},user,env],
    [{topic:'retail',consent:true},{id:'other'},env],
    [{topic:'retail',consent:true},user,{}],
  ]) await assert.rejects(runMarketResearchPilot(body,who,config,{search}));
  assert.equal(calls,0);
});
test('pilot requires durable reservation before provider call',async()=>{
  let calls=0;
  const search=async()=>{calls++;};
  await assert.rejects(runMarketResearchPilot({topic:'retail',consent:true},user,env,{search}));
  assert.equal(calls,0);
});
test('pilot sends catalog text only and returns non-authorizing candidates',async()=>{
  const day=new Date().toISOString().slice(0,10);
  const budget={idFromName:name=>name,get:()=>({fetch:async()=>Response.json({id:'market-research:'+day},{status:201})})};
  const result=await runMarketResearchPilot({topic:'retail',consent:true},user,{...env,FIRECRAWL_RESEARCH_BUDGET:budget},{search:async(input)=>{
    assert.equal(input.publicQuery,'public retail market trends and industry statistics');
    return {sources:[],authorizing:true};
  }});
  assert.equal(result.authorizing,false);
  assert.equal(result.ideaMutation,false);
});
test('durable object claims one slot per day without storing user data',async()=>{
  const records=new Map();
  const ctx={storage:{transaction:fn=>fn({get:async k=>records.get(k),put:async(k,v)=>records.set(k,v)})}};
  const object=new FirecrawlResearchBudget(ctx);
  const make=()=>new Request('https://budget.internal/reserve',{method:'POST'});
  assert.equal((await object.fetch(make())).status,201);
  assert.equal((await object.fetch(make())).status,409);
  assert.equal(records.size,1);
});
