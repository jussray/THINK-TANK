// The existing verified user session is the only identity input.
const ENDPOINT='https://jusspay.jussco.company/entitlements/thinktank';
export async function paidAccess(env,session){
  const entitlement=env.THINK_TANK_ENTITLEMENT_CODE;
  const token=session?.token;
  if(typeof entitlement!=='string'||!/^thinktank\.[a-z0-9_.-]{1,90}$/.test(entitlement)||
      typeof token!=='string'||!token||token.length>8000||
      typeof env.JUSSPAY?.fetch!=='function')return 'unavailable';
  const subject=env.SUPABASE_URL+'/auth/v1#'+session.user.id;
  try{
    const response=await env.JUSSPAY.fetch(new Request(ENDPOINT,{
      method:'GET',redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'}
    }));
    if(!response.ok)return 'unavailable';
    const row=await response.json();
    if(!row||row.subject!==subject||row.product!=='thinktank'||
        row.entitlement!==entitlement||row.mode!=='live')return 'unavailable';
    if(row.status==='inactive'&&!Object.hasOwn(row,'paidThrough'))return 'inactive';
    if(row.status!=='active'||!Number.isSafeInteger(row.paidThrough))return 'unavailable';
    return row.paidThrough>Math.floor(Date.now()/1000)?'active':'inactive';
  }catch{return 'unavailable';}
}
