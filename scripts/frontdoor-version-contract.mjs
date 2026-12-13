// Configuration proof only; no user data or binding values are returned.
export function inspectFrontdoorVersion({deployments,settings,version}){
  const active=deployments?.[0]?.versions;
  if(!Array.isArray(active)||active.length!==1||active[0].percentage!==100||
    typeof active[0].version_id!=="string"||version?.id!==active[0].version_id)throw new Error("Active front-door deployment is split or version identity is unverified");
  if(version.resources?.script_runtime?.compatibility_date!=="2026-10-16")throw new Error("Front-door compatibility date differs from checked-in configuration");
  function index(bindings){
    if(!Array.isArray(bindings))throw new Error("Binding metadata is unavailable");
    const map=new Map();
    for(const b of bindings){
      if(typeof b?.name!=="string"||typeof b.type!=="string"||map.has(b.name))throw new Error("Invalid or duplicated binding metadata");
      map.set(b.name,b);
    }
    return map;
  }
  const configured=index(settings?.bindings);
  const deployed=index(version.resources?.bindings);
  function bindingSetDrift(){
    const currentOnly=[...configured.keys()].filter(name=>!deployed.has(name)).sort();
    const activeOnly=[...deployed.keys()].filter(name=>!configured.has(name)).sort();
    return new Error(
      "Front-door binding set drift: current-only="+(currentOnly.join(",")||"none")
      +"; active-only="+(activeOnly.join(",")||"none")
    );
  }
  const app=configured.get("APP");
  if(app?.type!=="service"||app.service!=="think-tank"||app.environment!=="production")throw new Error("Unexpected APP service target");
  if(configured.get("PUBLIC_ORIGIN")?.text!=="https://thinktank.jussco.company"||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(configured.get("SUPABASE_URL")?.text||"")||
    (configured.get("SUPABASE_PUBLISHABLE_KEY")?.text||"").length<20)throw new Error("Required account configuration is unavailable or malformed");
  if(configured.size!==deployed.size)throw bindingSetDrift();
  const requiredTypes={APP:"service",JUSSPAY:"service",PUBLIC_ORIGIN:"plain_text",SUPABASE_URL:"plain_text",SUPABASE_PUBLISHABLE_KEY:"plain_text",
    AI_RECEIPTS:"durable_object_namespace",FIRECRAWL_RESEARCH_BUDGET:"durable_object_namespace",AI_RATE_LIMIT:"ratelimit",
    TT_FIRECRAWL_ENABLED:"plain_text",TT_EXA_ENABLED:"plain_text"};
  for(const [name,type] of Object.entries(requiredTypes)){
    if(configured.get(name)?.type!==type||deployed.get(name)?.type!==type)throw new Error("Required front-door binding missing or wrong type: "+name);
  }
  const pay=configured.get("JUSSPAY");
  if(pay.service!=="jusspay"||(pay.environment!=null&&pay.environment!=="production")||pay.entrypoint!=null)throw new Error("Unexpected JUSSPAY service target");
  for(const name of ["TT_FIRECRAWL_ENABLED","TT_EXA_ENABLED"]){
    if(!["true","false"].includes(configured.get(name).text))throw new Error("Invalid research feature flag: "+name);
  }
  for(const [name,b] of configured){
    const d=deployed.get(name);
    if(!d)throw bindingSetDrift();
    if(b.type!==d.type)throw new Error("Active binding type differs for "+name);
    if(b.type==="service"&&(b.service!==d.service||b.environment!==d.environment||b.entrypoint!==d.entrypoint))throw new Error("Active service binding differs");
    if(b.type==="plain_text"&&(typeof b.text!=="string"||b.text!==d.text))throw new Error("Active text binding value cannot be verified");
    if(b.type==="durable_object_namespace"){
      const expectedClass={AI_RECEIPTS:"AiReceipts",FIRECRAWL_RESEARCH_BUDGET:"FirecrawlResearchBudget"}[name];
      if(!expectedClass||b.class_name!==expectedClass||d.class_name!==expectedClass||
        !/^[a-f0-9]{32}$/i.test(b.namespace_id||"")||
        (b.script_name!=null&&b.script_name!=="think-tank-public-front-door")||
        (b.environment!=null&&b.environment!=="production")||b.dispatch_namespace!=null||
        ["namespace_id","script_name","environment","dispatch_namespace"].some(k=>b[k]!==d[k]))throw new Error("Active Durable Object binding differs or is unverified");
    }
    if(b.type==="ratelimit"){
      if(name!=="AI_RATE_LIMIT"||b.namespace_id!=="20261125"||d.namespace_id!==b.namespace_id||
        b.simple?.limit!==5||b.simple?.period!==60||d.simple?.limit!==b.simple.limit||
        d.simple?.period!==b.simple.period||(b.simple?.mitigation_timeout??0)!==0||(d.simple?.mitigation_timeout??0)!==0)throw new Error("Active rate limit binding differs or is unverified");
    }
    if(!["service","plain_text","durable_object_namespace","ratelimit"].includes(b.type))throw new Error("Binding type requires an explicit verification rule");
  }
  return {status:"configuration-consistent",activeVersion:version.id,bindingCount:configured.size};
}
