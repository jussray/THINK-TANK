/**
 * Production-shaped AI gateway for the existing Supabase-authenticated public
 * Worker. All gates are fail-closed; deployed AI is disabled until configured.
 *
 * The caller must supply the verified Supabase session and a server-side,
 * user-scoped vault reader. Never trust a client-submitted idea or history.
 * The AI has no write authority: drafts require founder review.
 */
import { interviewTurn } from '../revival/ai/interview-engine.mjs';
import { generateDraftPackage } from '../revival/ai/synthesis-engine.mjs';
import { createAnthropicProvider } from '../revival/ai/anthropic-provider.mjs';
import { receiptKey } from './ai-receipts.mjs';

export function aiLedgerReady(env) {
  return typeof env.AI_RECEIPTS?.idFromName==='function' && typeof env.AI_RECEIPTS?.get==='function' &&
    typeof env.THINK_TANK_AI_DAILY_MAX==='string' && /^(?:[1-9]|[1-9][0-9]|100)$/.test(env.THINK_TANK_AI_DAILY_MAX);
}

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_PATHS=new Set(['/api/ai/interview','/api/ai/synthesize']);

function validRecord(row, id, userId) {
  const record=row?.record;
  return row?.id===id && row.owner_user_id===userId &&
    record?.schemaVersion==='IdeaRecordV1' && record.id===id &&
    typeof record.idea==='string' && record.idea.trim().length>0 &&
    record.idea.length<=4000 && Array.isArray(record.answers) &&
    record.answers.length<=50;
}

// Narrow disclosure preflight, not the canonical shared Sauce Guard.
// Refuse rather than redact: the owner must review a new saved revision.
const CREDENTIAL_PATTERNS=[
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/i,
  /\b(?:api[_ -]?key|access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|password|authorization)\s*[:=]\s*["']?\S+/i,
  /\bBearer\s+[A-Za-z0-9._~+/-]{16,}/i,
  /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[A-Z0-9]{16})\b/,
  /\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/
];
function disclosureAllowed(record, answer) {
  if(!Array.isArray(record.answers)||record.answers.length>40)return false;
  const fields=[record.idea];
  for(const entry of record.answers){
    if(typeof entry?.question!=='string'||typeof entry?.answer!=='string'||entry.question.length>500||entry.answer.length>8000||!entry.question.trim()||!entry.answer.trim())return false;
    fields.push(entry.question,entry.answer);
  }
  if(answer!==undefined)fields.push(answer);
  let size=0;
  for(const field of fields){
    if(typeof field!=='string'||(size+=field.length)>32000||CREDENTIAL_PATTERNS.some(pattern=>pattern.test(field)))return false;
  }
  return true;
}

export async function handleAiAction({pathname,body,session,env,upstream,reply}) {
  if (!VALID_PATHS.has(pathname)) return reply({error:'Not found'},404);
  if (!session?.user?.id || !session.token) return reply({error:'Sign in required'},401);
  if (body?.externalAIConsent!==true) return reply({error:'External AI consent required for this request'},403);
  if (typeof body.ideaId!=='string' || !UUID.test(body.ideaId)) return reply({error:'Invalid idea ID'},400);
  if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision<1) return reply({error:'Consent must identify a saved idea revision'},400,session.set);
  if (pathname==='/api/ai/interview' && (body.answer!==undefined &&
      (typeof body.answer!=='string' || body.answer.trim().length===0 || body.answer.length>8000))) {
    return reply({error:'Invalid interview answer'},400);
  }
  // Do not accept client-submitted transcripts or draft modules.
  if (body.history!==undefined || body.record!==undefined || body.modules!==undefined) {
    return reply({error:'Unsupported AI input'},400);
  }
  if (env.THINK_TANK_AI_ENABLED!=='true') return reply({error:'External AI is disabled'},503);
  // Owner-only pilot: public user accounts need independently verified paid
  // entitlements before they may consume external model tokens.
  if (typeof env.THINK_TANK_AI_OWNER_USER_ID!=='string' ||
      !UUID.test(env.THINK_TANK_AI_OWNER_USER_ID)) {
    return reply({error:'AI owner access is not configured'},503);
  }
  if (session.user.id!==env.THINK_TANK_AI_OWNER_USER_ID) {
    return reply({error:'AI is not enabled for this account'},403);
  }
  if (!env.AI_RATE_LIMIT || typeof env.AI_RATE_LIMIT.limit!=='function' ||
      typeof env.ANTHROPIC_API_KEY!=='string' || !env.ANTHROPIC_API_KEY ||
      typeof env.THINK_TANK_AI_MODEL!=='string' || !env.THINK_TANK_AI_MODEL.trim()) {
    return reply({error:'AI service is not configured'},503);
  }

  // Owner isolation is enforced by the existing verified Supabase bearer and
  // explicit owner filter. No service role or unrelated record is involved.
  const query=new URLSearchParams({
    select:'id,owner_user_id,record,revision', id:'eq.'+body.ideaId,
    owner_user_id:'eq.'+session.user.id, limit:'1'
  });
  const fetched=await upstream(env,'/rest/v1/think_tank_idea_records?'+query,'GET',undefined,session.token);
  if (!fetched.ok || !Array.isArray(fetched.body)) return reply({error:'Private idea vault unavailable'},503);
  const row=fetched.body[0];
  if (!validRecord(row,body.ideaId,session.user.id)) return reply({error:'Idea not found'},404);
  if (row.revision!==body.expectedRevision) return reply({error:'Idea revision changed. Refresh and review before granting consent again.'},409,session.set);
  if(!disclosureAllowed(row.record,pathname.endsWith('/interview')?body.answer:undefined)) {
    return reply({error:'External disclosure refused. Review the saved idea for credentials or oversized input before requesting AI.'},422,session.set);
  }

  // Per-user Cloudflare rate-limit binding: no configured budget gate = no AI.
  // This location-scoped limiter is NOT a guaranteed global spend ceiling.
  const limiter=await env.AI_RATE_LIMIT.limit({key:session.user.id});
  if (!limiter?.success) return reply({error:'AI request limit reached'},429);

  if (!aiLedgerReady(env)) return reply({error:'Durable AI budget is not configured'},503,session.set);
  const action=pathname.endsWith('/synthesize')?'synthesize':'interview';
  const key=await receiptKey(row.id,row.revision,action,action==='interview'?body.answer:null);
  const ledger=env.AI_RECEIPTS.get(env.AI_RECEIPTS.idFromName(session.user.id));
  const ledgerCall=(path,payload)=>ledger.fetch(new Request('https://internal.invalid/'+path,{method:'POST',body:JSON.stringify(payload)}));
  const reserved=await ledgerCall('reserve',{key,action,revision:row.revision,max:Number(env.THINK_TANK_AI_DAILY_MAX)});
  if(reserved.status!==201) return reply({error:reserved.status===409?'This exact AI request already has a receipt':reserved.status===429?'Daily AI request limit reached':'AI receipt service unavailable'},[409,429].includes(reserved.status)?reserved.status:503,session.set);
  const reservation=await reserved.json();
  if(typeof reservation?.id!=='string'||!UUID.test(reservation.id))return reply({error:'Invalid AI reservation'},503,session.set);
  async function finish(status) {
    const response=await ledgerCall('finish',{key,id:reservation.id,status});
    if(!response.ok)throw new Error('Receipt write failed');
    const receipt=await response.json();
    if(receipt.id!==reservation.id||receipt.status!==status)throw new Error('Receipt mismatch');
    return {id:receipt.id,action,revision:row.revision,status,executionAuthority:false};
  }
  const provider=createAnthropicProvider({
    apiKey:env.ANTHROPIC_API_KEY,
    model:env.THINK_TANK_AI_MODEL,
    maxTokens:pathname==='/api/ai/synthesize'?4000:260,
    fetcher:globalThis.fetch
  });
  const record=row.record;
  try {
    if (pathname==='/api/ai/synthesize') {
      const draft=await generateDraftPackage({record,externalAIConsent:true},provider);
      return reply({...draft,sourceVaultRevision:row.revision,executionReceipt:await finish('completed')},200,session.set);
    }
    const history=record.answers.flatMap(a=>[
      {role:'assistant',content:a.question},{role:'user',content:a.answer}
    ]);
    const turn=await interviewTurn({
      record,history,answer:body.answer??null,externalAIConsent:true
    },provider);
    return reply({...turn,sourceVaultRevision:row.revision,executionReceipt:await finish('completed')},200,session.set);
  } catch {
    await finish('uncertain').catch(()=>null);
    return reply({error:'AI request or receipt completion failed; no idea was modified. Automatic retry is disabled.'},502,session.set);
  }
}
