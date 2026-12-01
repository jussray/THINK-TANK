// Internal, owner-scoped ledger. No raw input, output, tokens or external delivery.
export async function receiptKey(ideaId, revision, action, answer) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([ideaId,revision,action,answer??null])));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export class AiReceipts {
  constructor(state){this.storage=state.storage;}
  async fetch(request){
    const path=new URL(request.url).pathname;
    if(request.method!=='POST')return new Response(null,{status:405});
    let body;try{body=await request.json();}catch{return new Response(null,{status:400});}
    if(typeof body?.key!=='string'||!/^[a-f0-9]{64}$/.test(body.key))return new Response(null,{status:400});
    const slot='receipt:'+body.key;
    return this.storage.transaction(async tx=>{
      const existing=await tx.get(slot);
      if(path==='/lookup') return existing?Response.json(existing):new Response(null,{status:404});
      if(path==='/reserve'){
        if(!['interview','synthesize'].includes(body.action)||!Number.isSafeInteger(body.revision)||body.revision<1||!Number.isInteger(body.max)||body.max<1||body.max>100)return new Response(null,{status:400});
        if(existing)return new Response(null,{status:409});
        const day='count:'+new Date().toISOString().slice(0,10);
        const used=(await tx.get(day))??0;
        if(used>=body.max)return new Response(null,{status:429});
        const receipt={id:crypto.randomUUID(),action:body.action,revision:body.revision,status:'reserved',createdAt:new Date().toISOString()};
        await tx.put(slot,receipt);await tx.put(day,used+1);
        return Response.json(receipt,{status:201});
      }
      if(path==='/finish'){
        if(!existing||existing.id!==body.id||existing.status!=='reserved'||!['completed','uncertain'].includes(body.status))return new Response(null,{status:409});
        const receipt={...existing,status:body.status,finishedAt:new Date().toISOString()};
        await tx.put(slot,receipt);return Response.json(receipt);
      }
      return new Response(null,{status:404});
    });
  }
}
