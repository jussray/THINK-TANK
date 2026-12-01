import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnthropicProvider } from './anthropic-provider.mjs';

const input = { system: 'fixture only', messages: [{ role: 'user', content: 'synthetic idea' }] };

test('provider rejects redirects rather than forwarding credentials or private input', async () => {
  const calls = [];
  const provider = createAnthropicProvider({ apiKey: 'synthetic-key', model: 'fixture', fetcher: async (url, options) => {
    calls.push(url);
    if (options.redirect !== 'error') return Response.json({ content: [{ type: 'text', text: 'redirected response' }] });
    throw new TypeError('redirect refused');
  }});
  await assert.rejects(provider(input), /redirect refused/);
  assert.deepEqual(calls, ['https://api.anthropic.com/v1/messages']);
});

test('successful fixed-host response remains supported', async () => {
  const provider = createAnthropicProvider({ apiKey: 'synthetic-key', model: 'fixture', fetcher: async (url, options) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages');
    assert.equal(options.redirect, 'error');
    return Response.json({ content: [{ type: 'text', text: 'fixture answer' }] });
  }});
  assert.equal(await provider(input), 'fixture answer');
});
