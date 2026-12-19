import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyApiPath,
  resolveBackendMode,
  setByokKey,
  clearByokKeys,
} from '../src/utils/backendMode.ts';
import {
  handleZeroCostApiRequest,
  resolveByokModel,
  selectByokProvider,
  zeroCostUnavailableResponse,
} from '../src/utils/apiRouter.ts';

// Minimal sessionStorage/localStorage stand-ins for Node.
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}
(globalThis as any).sessionStorage = new MemoryStorage();
(globalThis as any).localStorage = new MemoryStorage();

const neverFetch = async () => {
  throw new Error('network must not be called');
};

test('backend mode: explicit env wins, prod defaults zero-cost, dev server', () => {
  assert.equal(resolveBackendMode('zero-cost', false), 'zero-cost');
  assert.equal(resolveBackendMode('server', true), 'server');
  assert.equal(resolveBackendMode(undefined, true), 'zero-cost');
  assert.equal(resolveBackendMode('', false), 'server');
});

test('api path classification for honest degradation', () => {
  assert.equal(classifyApiPath('/api/chat/stream'), 'chat');
  assert.equal(classifyApiPath('/api/billing/checkout'), 'billing');
  assert.equal(classifyApiPath('/api/audio/generate'), 'music-generation');
  assert.equal(classifyApiPath('/api/motion/generate'), 'video-generation');
  assert.equal(classifyApiPath('/api/vision/generate'), 'media-generation');
  assert.equal(classifyApiPath('/api/conversations'), 'data');
});

test('unavailable response is typed JSON, never SPA HTML', async () => {
  const res = zeroCostUnavailableResponse('/api/billing/checkout');
  assert.equal(res.status, 503);
  assert.match(res.headers.get('content-type') || '', /application\/json/);
  const data = await res.json();
  assert.equal(data.code, 'ZERO_COST_UNAVAILABLE');
  assert.equal(data.feature, 'billing');
  assert.equal(data.zeroCost, true);
});

test('chat without a BYOK key returns BYOK_KEY_REQUIRED, no network', async () => {
  clearByokKeys();
  const res = await handleZeroCostApiRequest(
    '/api/chat/stream',
    { method: 'POST', body: JSON.stringify({ prompt: 'hi', provider: 'auto' }) },
    neverFetch as any
  );
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.equal(data.code, 'BYOK_KEY_REQUIRED');
});

test('keys endpoint stores BYOK keys device-only and reports ignored providers', async () => {
  clearByokKeys();
  const res = await handleZeroCostApiRequest(
    '/api/keys',
    {
      method: 'POST',
      body: JSON.stringify({ groqApiKey: 'test-groq-key', falApiKey: 'test-fal-key' }),
    },
    neverFetch as any
  );
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.groqConfigured, true);
  assert.equal(data.geminiConfigured, false);
  assert.equal(data.storedOnDeviceOnly, true);
  assert.deepEqual(data.ignoredProviders, ['falApiKey']);
  clearByokKeys();
});

test('settings round-trip locally; plan is honest free', async () => {
  const save = await handleZeroCostApiRequest(
    '/api/user/settings',
    { method: 'POST', body: JSON.stringify({ theme: 'dark' }) },
    neverFetch as any
  );
  assert.equal((await save.json()).settings.theme, 'dark');
  const plan = await handleZeroCostApiRequest('/api/user/plan', { method: 'GET' }, neverFetch as any);
  const planData = await plan.json();
  assert.equal(planData.plan, 'free');
  assert.equal(planData.zeroCost, true);
});

test('provider/model selection maps app ids to free-tier defaults', () => {
  assert.equal(
    selectByokProvider('auto', { gemini: false, groq: true, openrouter: false }),
    'groq'
  );
  assert.equal(
    selectByokProvider('gemini', { gemini: false, groq: true, openrouter: false }),
    'groq'
  );
  assert.equal(
    selectByokProvider('auto', { gemini: false, groq: false, openrouter: false }),
    null
  );
  assert.equal(resolveByokModel('gemini', 'gemini-4-hydrogen'), 'gemini-2.5-flash');
  assert.equal(resolveByokModel('gemini', 'gemini-2.5-pro'), 'gemini-2.5-pro');
  assert.equal(resolveByokModel('groq', 'gemini-4-hydrogen'), 'llama-3.3-70b-versatile');
});

test('BYOK chat streams provider SSE transformed to RaOne events', async () => {
  clearByokKeys();
  setByokKey('groq', 'test-groq-key');
  let seenUrl = '';
  let seenAuth = '';
  const fakeFetch = async (url: string, init?: RequestInit) => {
    seenUrl = url;
    seenAuth = String((init?.headers as any)?.Authorization || '');
    const body =
      'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n' +
      'data: [DONE]\n\n';
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  };
  const res = await handleZeroCostApiRequest(
    '/api/chat/stream',
    {
      method: 'POST',
      body: JSON.stringify({ prompt: 'hi', provider: 'groq', model: 'gemini-4-hydrogen' }),
    },
    fakeFetch as any
  );
  assert.equal(res.status, 200);
  assert.equal(seenUrl, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(seenAuth, 'Bearer test-groq-key');
  const text = await res.text();
  assert.match(text, /"type":"start"/);
  assert.match(text, /"text":"Hel"/);
  assert.match(text, /"text":"lo"/);
  assert.match(text, /"type":"done"/);
  clearByokKeys();
});
