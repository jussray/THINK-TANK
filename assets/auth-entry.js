// Think Tank account entry. Never sends credentials if the same-origin account API is unavailable.
(() => {
  'use strict';
  const form = document.getElementById('signin-form') || document.getElementById('create-form');
  if (!form) return;
  const signup = form.id === 'create-form';
  const email = form.querySelector('#email');
  const password = form.querySelector('#password');
  const confirmPassword = form.querySelector('#confirm');
  const submit = form.querySelector('button[type="submit"]');
  const toggles = [...form.querySelectorAll('[data-password-toggle]')];
  function hidePasswords(){for(const toggle of toggles){const input=document.getElementById(toggle.dataset.passwordToggle);input.type='password';toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-label',input.id==='confirm'?'Show confirmation password':'Show password');}}
  for(const toggle of toggles)toggle.addEventListener('click',()=>{const input=document.getElementById(toggle.dataset.passwordToggle);if(input.disabled)return;const show=input.type==='password';input.type=show?'text':'password';toggle.setAttribute('aria-pressed',String(show));toggle.setAttribute('aria-label',(show?'Hide ':'Show ')+(input.id==='confirm'?'confirmation password':'password'));});
  const message = document.createElement('p');
  message.id = 'accountStatus';
  message.setAttribute('role', 'status');
  message.setAttribute('aria-live', 'polite');
  message.className = 'sub';
  message.textContent = 'Checking secure accounts…';
  form.before(message);
  submit.disabled = true;
  function enable(ready) {
    for (const input of [email, password, confirmPassword]) if (input) input.disabled = !ready;
    submit.disabled = !ready;
    for(const toggle of toggles)toggle.disabled=!ready;
    if(!ready)hidePasswords();
  }
  function say(text) { message.textContent = text; }
  async function api(path, body) {
    const response = await fetch(path, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Account operation was not accepted');
    return data;
  }
  async function setupSocial() {
    try {
      const response = await fetch('/api/auth/providers', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.providers)) return;
      const providers = ['chatgpt', 'google', 'apple'].filter(p => data.providers.includes(p));
      if (!providers.length) return;
      const section = document.createElement('section');
      section.setAttribute('aria-label', 'Social sign-in');
      const divider = document.createElement('div');
      divider.className = 'or';
      divider.textContent = 'or continue with';
      section.append(divider);
      const note = document.createElement('p');
      note.className = 'sub';
      note.textContent = 'Continuing may create a private account. Your account email is stored; ideas stay local until you choose to save them.';
      section.append(note);
      for (const provider of providers) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-social';
        button.style.marginTop = '12px';
        button.textContent = 'Continue with ' + ({chatgpt: 'ChatGPT', google: 'Google', apple: 'Apple'}[provider]);
        if (provider === 'chatgpt') button.setAttribute('data-oai-siwc-button', '');
        button.addEventListener('click', async () => {
          if (signup && !form.querySelector('input[name="accountConsent"]')?.checked) {
            return say('Please confirm you understand private account data storage.');
          }
          for (const item of section.querySelectorAll('button')) item.disabled = true;
          try {
            const started = await api('/api/auth/oauth/start', { provider, accountConsent: true });
            const target = new URL(started.url);
            if (target.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(target.hostname) ||
                target.pathname !== '/auth/v1/authorize') throw Error('Unexpected sign-in destination');
            window.location.assign(target.href);
          } catch { say('Social sign-in could not start. Try email sign-in instead.'); }
          finally { for (const item of section.querySelectorAll('button')) item.disabled = false; }
        });
        section.append(button);
      }
      form.after(section);
    } catch { /* Email account entry remains available. */ }
  }
  function setupCode() {
    if (signup) return;
    const section = document.createElement('section');
    section.setAttribute('aria-label', 'Email code sign-in');
    const divider = document.createElement('div'); divider.className = 'or'; divider.textContent = 'or use an email code';
    const request = document.createElement('button'); request.type = 'button'; request.className = 'btn-social'; request.textContent = 'Email me a sign-in code';
    const code = document.createElement('input'); code.type = 'text'; code.inputMode = 'numeric'; code.autocomplete = 'one-time-code';
    code.placeholder = 'Sign-in code'; code.setAttribute('aria-label', 'Sign-in code'); code.style.marginTop = '12px';
    const verify = document.createElement('button'); verify.type = 'button'; verify.className = 'btn-social'; verify.textContent = 'Sign in with code'; verify.style.marginTop = '12px';
    request.addEventListener('click', async () => {
      const value = email?.value.trim() || '';
      if (!value) return say('Enter your email first.');
      request.disabled = true;
      try { const data = await api('/api/auth/request-code', { email: value }); say(data.message || 'If this address has an account, a sign-in code may arrive.'); }
      catch { say('Code request could not be completed. Try again.'); }
      finally { request.disabled = false; }
    });
    verify.addEventListener('click', async () => {
      const value = email?.value.trim() || '';
      if (!value || !code.value.trim()) return say('Enter your email and sign-in code.');
      verify.disabled = true;
      try { await api('/api/auth/verify-code', { email: value, code: code.value.trim() }); code.value = ''; window.location.assign('./workspace.html'); }
      catch (error) { code.value = ''; say(error instanceof Error ? error.message : 'Sign-in code was not accepted.'); }
      finally { verify.disabled = false; }
    });
    section.append(divider, request, code, verify);
    form.after(section);
  }
  async function initialize() {
    try {
      const response = await fetch('/api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
      const state = await response.json().catch(() => null);
      if (!state || state.service !== 'think-tank-auth-v1' || (response.status !== 200 && response.status !== 401)) throw Error('Unavailable');
      if (response.status === 200) {
        window.location.assign('./workspace.html');
        submit.disabled = true;
        return;
      }
      enable(true);
      say(signup ? 'Create your private account. You will need to verify your email before signing in.' :
        'Use your verified account to access your private cloud vault.');
      if (new URLSearchParams(window.location.search).get('social') === 'unavailable') say('Social sign-in was not completed. Try again or use email.');
      setupCode();
      void setupSocial();
    } catch {
      enable(false);
      say('Secure account service is not available. Workspace access is paused until it returns; do not enter a password.');
    }
  }
  form.setAttribute('method', 'post');
  form.setAttribute('action', '#');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const value = email?.value.trim() || '';
    const secret = password?.value || '';
    if (!value || secret.length < 12) return say('Enter an email and a password of at least 12 characters.');
    if (signup && secret !== (confirmPassword?.value || '')) return say('Passwords do not match.');
    if (signup && !form.querySelector('input[name="accountConsent"]')?.checked) {
      return say('Please confirm you understand private account data storage.');
    }
    submit.disabled = true;
    hidePasswords();
    say('Checking your request…');
    try {
      const data = await api(signup ? '/api/auth/signup' : '/api/auth/login', { email: value, password: secret });
      password.value = '';
      if (confirmPassword) confirmPassword.value = '';
      if (signup) say(data.message || 'Check your email and verify your address, then sign in.');
      else window.location.assign('./workspace.html');
    } catch (error) {
      password.value = '';
      if (confirmPassword) confirmPassword.value = '';
      say(error instanceof Error ? error.message : 'Account operation failed');
    } finally { submit.disabled = false; }
  });
  void initialize();
})();