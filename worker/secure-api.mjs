import '../app/contracts/runtime-contracts.js';
import { handleAiAction, aiLedgerReady } from './ai-gateway.mjs';
import { receiptKey } from './ai-receipts.mjs';
import { runMarketResearchPilot } from '../revival/ai/firecrawl-pilot.mjs';
import { exaPilotStatus, runExaResearchPilot } from '../revival/ai/exa-pilot.mjs';
import { paidAccess } from './paid-access.mjs';
// Account session and private-vault API for the public Think Tank Worker.
const TABLE = 'think_tank_idea_records';
const COOKIE_ACCESS = '__Host-tt_access';
const COOKIE_REFRESH = '__Host-tt_refresh';
const COOKIE_OAUTH = '__Host-tt_oauth';
const OAUTH_PROVIDERS = Object.freeze({ google: 'THINK_TANK_GOOGLE_AUTH_ENABLED', apple: 'THINK_TANK_APPLE_AUTH_ENABLED', chatgpt: 'THINK_TANK_CHATGPT_AUTH_ENABLED' });
function providerEnabled(env, provider) {
  return Object.hasOwn(OAUTH_PROVIDERS, provider) && env[OAUTH_PROVIDERS[provider]] === 'true';
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function oauthRedirect(path, cookies = []) {
  const headers = new Headers({ Location: path, 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(null, { status: 303, headers });
}
async function availableProviders(env) {
  const enabled = Object.keys(OAUTH_PROVIDERS).filter(p => providerEnabled(env, p));
  if (!enabled.length) return [];
  const settings = await upstream(env, '/auth/v1/settings', 'GET');
  return settings.ok ? enabled.filter(p => settings.body?.external?.[p === 'chatgpt' ? 'custom:chatgpt' : p] === true) : [];
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_ORIGIN = 'https://thinktank.jussco.company';
const MAX_BODY_BYTES = 1_000_000;
function result(data, status = 200, cookies = []) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  });
  for (const item of cookies) headers.append('Set-Cookie', item);
  return new Response(JSON.stringify(data), { status, headers });
}
function cookie(name, value, seconds) {
  return name + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=' + seconds + '; Secure; HttpOnly; SameSite=Lax';
}
function clearCookies() {
  return [cookie(COOKIE_ACCESS, '', 0), cookie(COOKIE_REFRESH, '', 0)];
}
function sessionCookies(session) {
  const expires = Math.max(1, Math.min(Number(session.expires_in) || 3600, 3600));
  return [cookie(COOKIE_ACCESS, session.access_token, expires), cookie(COOKIE_REFRESH, session.refresh_token, 30 * 86400)];
}
function cookiesFor(request) {
  const out = Object.create(null);
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const key = part.slice(0, at).trim();
    try { out[key] = decodeURIComponent(part.slice(at + 1).trim()); } catch { /* malformed cookie rejected */ }
  }
  return out;
}
function sameOriginMutation(request, env) {
  const origin = env.PUBLIC_ORIGIN || DEFAULT_ORIGIN;
  const suppliedOrigin = request.headers.get('Origin');
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  return suppliedOrigin === origin && (fetchSite === null || fetchSite === 'same-origin');
}
async function readBody(request) {
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) throw new Error('Expected JSON');
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY_BYTES) throw new Error('Payload too large');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing request body');
  let total = 0;
  const chunks = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) { await reader.cancel(); throw new Error('Payload too large'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error('Invalid JSON'); }
}
function configReady(env) {
  if (typeof env.SUPABASE_URL !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL)) return false;
  return typeof env.SUPABASE_PUBLISHABLE_KEY === 'string' && env.SUPABASE_PUBLISHABLE_KEY.length >= 20;
}
async function upstream(env, path, method, data, bearer) {
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Accept: 'application/json' };
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  if (path.startsWith('/rest/v1/') && ['POST', 'PATCH'].includes(method)) headers.Prefer = 'return=representation';
  const response = await fetch(env.SUPABASE_URL + path, {
    method, headers, redirect: 'error', body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(12000)
  });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* invalid upstream body fails closed */ }
  return { status: response.status, body, ok: response.ok };
}
async function verifiedUser(env, token) {
  if (!token) return null;
  const response = await upstream(env, '/auth/v1/user', 'GET', undefined, token);
  if (response.status === 429 || response.status >= 500) throw new Error('Account provider temporarily unavailable');
  const user = response.body;
  return response.ok && typeof user?.id === 'string' && UUID.test(user.id) && user.email_confirmed_at ? user : null;
}
async function authenticate(request, env) {
  const stored = cookiesFor(request);
  const access = stored[COOKIE_ACCESS];
  const current = await verifiedUser(env, access);
  if (current) return { user: current, token: access, set: [] };
  if (!stored[COOKIE_REFRESH]) return null;
  const refreshed = await upstream(env, '/auth/v1/token?grant_type=refresh_token', 'POST', { refresh_token: stored[COOKIE_REFRESH] });
  if (refreshed.status === 429 || refreshed.status >= 500) throw new Error('Account provider temporarily unavailable');
  if (!refreshed.ok || !refreshed.body?.access_token || !refreshed.body?.refresh_token) return null;
  const user = await verifiedUser(env, refreshed.body.access_token);
  return user ? { user, token: refreshed.body.access_token, set: sessionCookies(refreshed.body) } : null;
}
function validatedIdea(body, id = null) {
  const record = body?.record;
  if (!record || typeof record !== 'object' || Array.isArray(record) || record.schemaVersion !== 'IdeaRecordV1' ||
      typeof record.id !== 'string' || !UUID.test(record.id) || (id && id !== record.id) ||
      typeof record.idea !== 'string' || !record.idea.trim() || record.idea.length > 4000) return null;
  try {
    return globalThis.ThinkTankContracts.normalizeIdeaRecordV1(record);
  } catch {
    return null;
  }
}
function safeMember(user) {
  return { userId: user.id, email: typeof user.email === 'string' ? user.email : null };
}
export async function api(request, env, pathname) {
  if (!configReady(env)) return result({ error: 'Account service unavailable' }, 503);
  const method = request.method.toUpperCase();
  if (!['GET', 'POST', 'PUT'].includes(method)) return result({ error: 'Method not allowed' }, 405);
  if (method !== 'GET' && !sameOriginMutation(request, env)) return result({ error: 'Invalid request origin' }, 403);
  let body;
  if (method !== 'GET') {
    try { body = await readBody(request); }
    catch (error) { return result({ error: error.message === 'Payload too large' ? 'Payload too large' : 'Invalid JSON request' }, error.message === 'Payload too large' ? 413 : 400); }
  }
  try {
    if (pathname === '/api/auth/providers' && method === 'GET') {
      return result({ providers: await availableProviders(env) });
    }
    if (pathname === '/api/auth/oauth/start' && method === 'POST') {
      const provider = body?.provider;
      const origin = env.PUBLIC_ORIGIN || DEFAULT_ORIGIN;
      if (new URL(request.url).origin !== origin || body?.accountConsent !== true ||
          typeof provider !== 'string' || !(await availableProviders(env)).includes(provider)) {
        return result({ error: 'Social sign-in is unavailable or consent is missing' }, 400);
      }
      const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      const authorize = new URL(env.SUPABASE_URL + '/auth/v1/authorize');
      authorize.searchParams.set('provider', provider === 'chatgpt' ? 'custom:chatgpt' : provider);
      authorize.searchParams.set('redirect_to', origin + '/api/auth/oauth/callback');
      authorize.searchParams.set('code_challenge', challenge);
      authorize.searchParams.set('code_challenge_method', 's256');
      return result({ url: authorize.toString() }, 200, [cookie(COOKIE_OAUTH, provider + '.' + verifier, 600)]);
    }
    if (pathname === '/api/auth/oauth/callback' && method === 'GET') {
      const clear = cookie(COOKIE_OAUTH, '', 0);
      const fail = () => oauthRedirect('/signin.html?social=unavailable', [clear]);
      const url = new URL(request.url);
      const pending = (cookiesFor(request)[COOKIE_OAUTH] || '').split('.');
      const [provider, verifier] = pending;
      const code = url.searchParams.get('code');
      if (url.origin !== (env.PUBLIC_ORIGIN || DEFAULT_ORIGIN) || pending.length !== 2 ||
          !providerEnabled(env, provider) || !/^[A-Za-z0-9_-]{43}$/.test(verifier || '') ||
          !code || code.length > 1024 || url.searchParams.has('error')) return fail();
      try {
        // Recheck ChatGPT readiness before exchanging a pending code: provider approval may have changed since start.
        if (provider === 'chatgpt' && !(await availableProviders(env)).includes(provider)) return fail();
        const exchanged = await upstream(env, '/auth/v1/token?grant_type=pkce', 'POST', { auth_code: code, code_verifier: verifier });
        const access = exchanged.body?.access_token, refresh = exchanged.body?.refresh_token;
        if (!exchanged.ok || typeof access !== 'string' || !access || access.length > 16384 ||
            typeof refresh !== 'string' || !refresh || refresh.length > 16384) return fail();
        const user = await verifiedUser(env, access);
        if (!user) return fail();
        // Defense in depth: PKCE binds the transaction; the returned verified
        // account must also list the expected provider before session issuance.
        // This is not proof of privileged founder identity or a paid entitlement.
        if (provider === 'chatgpt' && (!Array.isArray(user.identities) ||
            !user.identities.some(identity => identity && typeof identity === 'object' &&
              identity.provider === 'custom:chatgpt'))) return fail();
        return oauthRedirect('/workspace.html', [clear, ...sessionCookies(exchanged.body)]);
      } catch { return fail(); }
    }
    if (pathname === '/api/auth/signup' && method === 'POST') {
      const email = body?.email, password = body?.password;
      if (typeof email !== 'string' || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email) ||
          typeof password !== 'string' || password.length < 12 || password.length > 128) {
        return result({ error: 'Use a valid email and a password of 12–128 characters' }, 400);
      }
      const created = await upstream(env, '/auth/v1/signup', 'POST', { email, password });
      if (!created.ok) return result({ error: 'Registration unavailable or request not accepted' }, created.status === 429 ? 429 : 400);
      return result({ message: 'Check your email to verify your account, then sign in.' }, 202);
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      if (typeof body?.email !== 'string' || typeof body?.password !== 'string') return result({ error: 'Email and password required' }, 400);
      const signed = await upstream(env, '/auth/v1/token?grant_type=password', 'POST', { email: body.email, password: body.password });
      if (!signed.ok || !signed.body?.access_token || !signed.body?.refresh_token) return result({ error: 'Incorrect credentials or unverified account' }, 401);
      const user = await verifiedUser(env, signed.body.access_token);
      if (!user) return result({ error: 'Verify your email before signing in' }, 403);
      return result({ user: safeMember(user) }, 200, sessionCookies(signed.body));
    }
    if (pathname === '/api/auth/request-code' && method === 'POST') {
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!email || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email)) return result({ error: 'Use a valid email' }, 400);
      // Chief email-code parity: login never enrolls (create_user:false) and the
      // response is generic so account existence is never disclosed.
      await upstream(env, '/auth/v1/otp', 'POST', { email, create_user: false }).catch(() => null);
      return result({ message: 'If this address has an account, a sign-in code may arrive.' }, 202);
    }
    if (pathname === '/api/auth/verify-code' && method === 'POST') {
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const code = typeof body?.code === 'string' ? body.code.trim() : '';
      if (!email || email.length > 254 || !/^\S+@\S+\.\S+$/.test(email) || !/^\d{6,10}$/.test(code)) {
        return result({ error: 'Email and sign-in code required' }, 400);
      }
      const signed = await upstream(env, '/auth/v1/verify', 'POST', { type: 'email', email, token: code });
      if (!signed.ok || !signed.body?.access_token || !signed.body?.refresh_token) return result({ error: 'Incorrect or expired sign-in code' }, 401);
      const user = await verifiedUser(env, signed.body.access_token);
      if (!user) return result({ error: 'Verify your email before signing in' }, 403);
      return result({ user: safeMember(user) }, 200, sessionCookies(signed.body));
    }
    if (pathname === '/api/auth/logout' && method === 'POST') {
      const token = cookiesFor(request)[COOKIE_ACCESS];
      if (token) await upstream(env, '/auth/v1/logout', 'POST', undefined, token).catch(() => null);
      return result({ signedOut: true }, 200, clearCookies());
    }
    const session = await authenticate(request, env);
    if (!session) return result({ error: 'Sign in required', ...(pathname === '/api/auth/me' ? {service: 'think-tank-auth-v1'} : {}) }, 401, clearCookies());
    if (pathname === '/api/auth/me' && method === 'GET') return result({ service: 'think-tank-auth-v1', user: safeMember(session.user) }, 200, session.set);
    const paid = await paidAccess(env, session);
    if (paid === 'unavailable') return result({error:'Subscription verification unavailable',code:'BILLING_UNAVAILABLE'},503,session.set);
    if (paid !== 'active') return result({error:'An active Think Tank subscription is required',code:'SUBSCRIPTION_REQUIRED'},402,session.set);
    if (pathname === '/api/access' && method === 'GET') return result({access:'active'},200,session.set);
    if (pathname === '/api/research/exa/status' && method === 'GET') {
      return result(exaPilotStatus(session.user, env), 200, session.set);
    }
    if (pathname === '/api/research/exa' && method === 'POST') {
      try {
        return result(await runExaResearchPilot(body, session.user, env), 200, session.set);
      } catch (error) {
        const status = error.message === 'NOT_AUTHORIZED' ? 403
          : error.message === 'EXA_INVALID_REQUEST' ? 400
          : error.message === 'BUDGET_BLOCKED' ? 429 : 503;
        return result({error:'Research request not completed'},status,session.set);
      }
    }
    if (pathname === '/api/research/status' && method === 'GET') {
      const owners=String(env.TT_FIRECRAWL_OWNER_IDS||'').split(',').map(id=>id.trim());
      const enabled=env.TT_FIRECRAWL_ENABLED==='true' && typeof env.FIRECRAWL_API_KEY==='string' &&
        Boolean(env.FIRECRAWL_API_KEY.trim()) && owners.includes(session.user.id) &&
        typeof env.FIRECRAWL_RESEARCH_BUDGET?.idFromName==='function' && typeof env.FIRECRAWL_RESEARCH_BUDGET?.get==='function';
      return result({enabled,topics:enabled?['retail','education','productivity','entertainment','accessibility']:[],requiresExplicitConsent:true},200,session.set);
    }
    if (pathname === '/api/research/market' && method === 'POST') {
      if (env.TT_FIRECRAWL_ENABLED !== 'true') return result({ error: 'Research unavailable' }, 503, session.set);
      try {
        const observation = await runMarketResearchPilot(body, session.user, env);
        return result(observation, 200, session.set);
      } catch (error) {
        const status = error.message === 'NOT_AUTHORIZED' ? 403
          : error.message === 'INVALID_RESEARCH_REQUEST' ? 400
          : error.message === 'BUDGET_BLOCKED' ? 429 : 503;
        return result({ error: 'Research request not completed' }, status, session.set);
      }
    }
    if (pathname === '/api/ai/status' && method === 'GET') {
      return result({
        enabled: env.THINK_TANK_AI_ENABLED === 'true' &&
          typeof env.THINK_TANK_AI_OWNER_USER_ID === 'string' &&
          session.user.id === env.THINK_TANK_AI_OWNER_USER_ID &&
          typeof env.ANTHROPIC_API_KEY === 'string' && Boolean(env.ANTHROPIC_API_KEY) &&
          typeof env.THINK_TANK_AI_MODEL === 'string' && Boolean(env.THINK_TANK_AI_MODEL.trim()) &&
          typeof env.AI_RATE_LIMIT?.limit === 'function' && aiLedgerReady(env),
        requiresExplicitConsent: true,
        provider: 'Anthropic',
        source: 'selected-private-idea'
      }, 200, session.set);
    }
    // Recovery is owner-scoped and never calls a model or consumes a request allowance.
    if (pathname === '/api/ai/receipt') {
      if (method !== 'POST') return result({error:'Method not allowed'},405,session.set);
      if (session.user.id !== env.THINK_TANK_AI_OWNER_USER_ID) return result({error:'Receipt not found'},404,session.set);
      if (typeof env.AI_RECEIPTS?.idFromName !== 'function' || typeof env.AI_RECEIPTS?.get !== 'function') return result({error:'Receipt service unavailable'},503,session.set);
      if (typeof body?.ideaId !== 'string' || !UUID.test(body.ideaId) ||
          !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1 ||
          !['interview','synthesize'].includes(body.action) ||
          (body.answer !== undefined && (body.action !== 'interview' || typeof body.answer !== 'string' || !body.answer.trim() || body.answer.length > 8000))) {
        return result({error:'Invalid receipt lookup'},400,session.set);
      }
      const key = await receiptKey(body.ideaId,body.expectedRevision,body.action,body.answer);
      const ledger = env.AI_RECEIPTS.get(env.AI_RECEIPTS.idFromName(session.user.id));
      const found = await ledger.fetch(new Request('https://internal.invalid/lookup',{method:'POST',body:JSON.stringify({key})}));
      if (found.status === 404) return result({error:'Receipt not found'},404,session.set);
      if (!found.ok) return result({error:'Receipt service unavailable'},503,session.set);
      const r = await found.json();
      if (!UUID.test(r?.id ?? '') || r.action !== body.action || r.revision !== body.expectedRevision ||
          !['reserved','completed','uncertain'].includes(r.status)) return result({error:'Invalid receipt'},503,session.set);
      return result({executionReceipt:{id:r.id,action:r.action,revision:r.revision,status:r.status,executionAuthority:false}},200,session.set);
    }
    if (pathname === '/api/ai/interview' || pathname === '/api/ai/synthesize') {
      if (method !== 'POST') return result({ error: 'Method not allowed' },405);
      return await handleAiAction({ pathname, body, session, env, upstream, reply:result });
    }
    if (pathname === '/api/ideas' && method === 'GET') {
      const where = new URLSearchParams({ select: 'id,title,revision,updated_at', owner_user_id: 'eq.' + session.user.id, order: 'updated_at.desc', limit: '100' });
      const got = await upstream(env, '/rest/v1/' + TABLE + '?' + where, 'GET', undefined, session.token);
      return got.ok && Array.isArray(got.body) ? result({ ideas: got.body }, 200, session.set) : result({ error: 'Idea vault unavailable' }, 503);
    }
    if (pathname === '/api/ideas' && method === 'POST') {
      const record = validatedIdea(body);
      if (!record) return result({ error: 'Invalid IdeaRecordV1' }, 400, session.set);
      const data = { id: record.id, owner_user_id: session.user.id, title: record.idea, record, revision: 1 };
      const got = await upstream(env, '/rest/v1/' + TABLE, 'POST', data, session.token);
      if (got.status === 409 || got.body?.code === '23505') return result({ error: 'Already stored; retrieve the current revision before updating' }, 409);
      if (!got.ok) return result({ error: 'Idea was not saved' }, 503);
      return result({ saved: true, id: data.id, revision: 1 }, 201, session.set);
    }
    const match = /^\/api\/ideas\/([0-9a-f-]+)$/i.exec(pathname);
    if (match && UUID.test(match[1])) {
      const id = match[1];
      if (method === 'GET') {
        const query = new URLSearchParams({ select: 'id,record,revision,updated_at', id: 'eq.' + id, owner_user_id: 'eq.' + session.user.id, limit: '1' });
        const got = await upstream(env, '/rest/v1/' + TABLE + '?' + query, 'GET', undefined, session.token);
        return got.ok && Array.isArray(got.body) ? (got.body[0] ? result({ idea: got.body[0] }, 200, session.set) : result({ error: 'Not found' }, 404)) : result({ error: 'Idea vault unavailable' }, 503);
      }
      if (method === 'PUT') {
        const record = validatedIdea(body, id);
        if (!record || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1) return result({ error: 'Invalid revision or IdeaRecordV1' }, 400, session.set);
        const expected = body.expectedRevision;
        const query = new URLSearchParams({ id: 'eq.' + id, owner_user_id: 'eq.' + session.user.id, revision: 'eq.' + expected, select: 'id,revision' });
        const got = await upstream(env, '/rest/v1/' + TABLE + '?' + query, 'PATCH', { record, title: record.idea, revision: expected + 1, updated_at: new Date().toISOString() }, session.token);
        return got.ok && Array.isArray(got.body) ? (got.body[0] ? result({ saved: true, revision: got.body[0].revision }, 200, session.set) : result({ error: 'Conflict or inaccessible idea; reload before saving' }, 409)) : result({ error: 'Idea was not saved' }, 503);
      }
    }
    return result({ error: 'Not found' }, 404);
  } catch {
    return result({ error: 'Service temporarily unavailable' }, 503);
  }
}