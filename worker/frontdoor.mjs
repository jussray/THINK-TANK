export { AiReceipts } from './ai-receipts.mjs';
import { api } from './secure-api.mjs';
export { FirecrawlResearchBudget } from '../revival/ai/firecrawl-pilot.mjs';
// Only the marketing entrance and account entry are anonymous. All other assets require a verified account.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; worker-src 'none'; manifest-src 'none'";
const PUBLIC_PAGES = new Set(['/', '/landing', '/landing.html', '/signin', '/signin.html', '/create-account', '/create-account.html']);
const PUBLIC_FILES = new Set(['/robots.txt', '/sitemap.xml', '/llms.txt', '/version.json', '/assets/hero-scene.jpg', '/assets/think-tank-hero-scene.webp', '/assets/orb-critic.jpg', '/assets/orb-score.jpg', '/assets/orb-synth.jpg', '/assets/orb-match.jpg', '/assets/auth.css', '/assets/motion.css', '/assets/motion.js', '/assets/auth-entry.js']);
function sessionCookies(headers, source) {
  const values = typeof source.getSetCookie === 'function' ? source.getSetCookie() :
    typeof source.getAll === 'function' ? source.getAll('Set-Cookie') : (source.get('Set-Cookie') || '').split(/,\s*(?=__Host-tt_)/).filter(Boolean);
  for (const value of values) headers.append('Set-Cookie', value);
}
function privateHeaders(headers) {
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
}
function assetPath(pathname) {
  if (pathname === '/') return '/landing';
  if (pathname === '/app' || pathname === '/index' || pathname === '/index.html') return '/';
  if (pathname.endsWith('.html')) return pathname.slice(0, -5);
  return pathname;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return api(request, env, url.pathname);
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405});
    const publicRoute = PUBLIC_PAGES.has(url.pathname) || PUBLIC_FILES.has(url.pathname);
    let session;
    if (!publicRoute) {
      const check = new Request(new URL('/api/access', url), {headers: {Cookie: request.headers.get('Cookie') || ''}});
      session = await api(check, env, '/api/access');
      if (session.status !== 200) {
        const headers = new Headers();
        privateHeaders(headers);
        sessionCookies(headers, session.headers);
        if (session.status === 402) return new Response('An active Think Tank subscription is required. Your account remains signed in.', {status: 402, headers});
        if (session.status !== 401) return new Response('Account or subscription verification unavailable', {status: 503, headers});
        if (url.pathname.startsWith('/app/') || url.pathname.startsWith('/assets/')) return new Response('Sign in required', {status: 401, headers});
        // Anonymous page navigation returns to the welcome screen, not the app.
        headers.set('Location', '/');
        return new Response(null, {status: 303, headers});
      }
    }
    const target = new URL(request.url);
    target.pathname = assetPath(url.pathname);
    const upstreamHeaders = new Headers(request.headers);
    upstreamHeaders.delete('Cookie');
    upstreamHeaders.delete('Authorization');
    const resp = await env.APP.fetch(new Request(target.toString(), {method: request.method, headers: upstreamHeaders}));
    const headers = new Headers(resp.headers);
    headers.set('Content-Security-Policy', CSP);
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', 'DENY');
    if (!publicRoute) { privateHeaders(headers); sessionCookies(headers, session.headers); }
    else if (url.pathname === '/' || url.pathname === '/landing' || url.pathname === '/landing.html') headers.set('X-Robots-Tag', 'index, follow');
    else if (PUBLIC_PAGES.has(url.pathname)) privateHeaders(headers);
    return new Response(resp.body, {status: resp.status, statusText: resp.statusText, headers});
  }
};