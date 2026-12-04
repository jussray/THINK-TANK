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
  const rate=configured.get("AI_RATE_LIMIT");
  if(rate?.type!=="ratelimit"||rate.namespace_id!=="20261125"||rate.simple?.limit!==5||rate.simple?.period!==60||(rate.simple?.mitigation_timeout??0)!==0)throw new Error("Required AI rate-limit binding is unavailable or malformed");
  const receipts=configured.get("AI_RECEIPTS");
  if(receipts?.type!=="durable_object_namespace"||receipts.class_name!=="AiReceipts"||typeof receipts.namespace_id!=="string"||!receipts.namespace_id.trim()||
    (receipts.script_name!=null&&receipts.script_name!=="think-tank-public-front-door")||(receipts.environment!=null&&receipts.environment!=="production")||receipts.dispatch_namespace!=null)throw new Error("Required AI receipt binding is unavailable or malformed");
  for(const [name,b] of configured){
    const d=deployed.get(name);
    if(!d)throw bindingSetDrift();
    if(b.type!==d.type)throw new Error("Active binding type differs for "+name);
    if(b.type==="service"&&(b.service!==d.service||b.environment!==d.environment||b.entrypoint!==d.entrypoint))throw new Error("Active service binding differs");
    if(b.type==="plain_text"&&(typeof b.text!=="string"||b.text!==d.text))throw new Error("Active text binding value cannot be verified");
    if(b.type==="ratelimit"&&(name!=="AI_RATE_LIMIT"||b.namespace_id!==d.namespace_id||b.simple?.limit!==d.simple?.limit||b.simple?.period!==d.simple?.period||(b.simple?.mitigation_timeout??0)!==(d.simple?.mitigation_timeout??0)))throw new Error("Active AI rate-limit binding differs");
    if(b.type==="durable_object_namespace"&&(name!=="AI_RECEIPTS"||b.class_name!==d.class_name||b.namespace_id!==d.namespace_id||b.script_name!==d.script_name||b.environment!==d.environment||b.dispatch_namespace!==d.dispatch_namespace))throw new Error("Active AI receipt binding differs");
    if(!["service","plain_text","ratelimit","durable_object_namespace"].includes(b.type))throw new Error("Binding type requires an explicit verification rule");
  }
  return {status:"configuration-consistent",activeVersion:version.id,bindingCount:configured.size};
}
