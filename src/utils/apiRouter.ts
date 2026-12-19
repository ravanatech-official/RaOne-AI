/**
 * Zero-cost /api/* router — the single choke point behind authFetch.
 *
 * Hosting has no backend: an unguarded fetch('/api/...') would return
 * 200 + index.html and explode as a JSON parse error. In zero-cost mode
 * every /api/* call is answered here instead:
 *   - /api/chat/stream  -> BYOK direct-from-browser (Gemini/Groq/OpenRouter)
 *   - /api/keys         -> sessionStorage vault on this device only
 *   - /api/user/settings-> localStorage profile on this device only
 *   - /api/user/plan    -> honest free plan
 *   - everything else   -> typed ZERO_COST_UNAVAILABLE JSON (503)
 * No request is ever sent to a RaOne server, because there is none.
 */

import {
  byokConfiguredMap,
  classifyApiPath,
  clearByokKeys,
  getByokKey,
  setByokKey,
  unavailableMessage,
  type ApiFeature,
  type ByokProvider,
} from './backendMode.ts';

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

const SETTINGS_STORAGE_KEY = 'raone_zero_cost_settings_v1';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function zeroCostUnavailableResponse(
  pathname: string,
  feature: ApiFeature = classifyApiPath(pathname)
): Response {
  return jsonResponse(
    {
      success: false,
      error: unavailableMessage(feature),
      code: feature === 'chat' ? 'BYOK_KEY_REQUIRED' : 'ZERO_COST_UNAVAILABLE',
      feature,
      zeroCost: true,
    },
    503
  );
}

// ---------------------------------------------------------------------------
// BYOK provider / model selection (pure, unit-tested)
// ---------------------------------------------------------------------------

export function selectByokProvider(
  requestedProvider: string | undefined,
  configured: Record<ByokProvider, boolean>
): ByokProvider | null {
  const requested = (requestedProvider || 'auto').toLowerCase();
  if (
    (requested === 'gemini' || requested === 'groq' || requested === 'openrouter') &&
    configured[requested]
  ) {
    return requested;
  }
  if (requested !== 'auto' && requested !== 'local') {
    // Explicit provider without a key: still fall back to any key the
    // user actually provided rather than failing the chat outright.
  }
  if (configured.gemini) return 'gemini';
  if (configured.groq) return 'groq';
  if (configured.openrouter) return 'openrouter';
  return null;
}

const DEFAULT_BYOK_MODELS: Record<ByokProvider, string> = {
  gemini: 'gemini-2.5-flash',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
};

export function resolveByokModel(
  provider: ByokProvider,
  requestedModel: string | undefined
): string {
  const model = (requestedModel || '').trim();
  // App-internal model ids (e.g. "gemini-4-hydrogen", "local:...") are not
  // provider model ids; only pass through ids that plausibly belong to the
  // chosen provider, otherwise use a known free-tier default.
  if (provider === 'gemini' && /^gemini-\d+\.\d+/.test(model)) return model;
  if (provider === 'groq' && /^(llama|mixtral|gemma|qwen|deepseek|moonshotai|openai\/gpt-oss)/i.test(model)) {
    return model;
  }
  if (provider === 'openrouter' && model.includes('/')) return model;
  return DEFAULT_BYOK_MODELS[provider];
}

// ---------------------------------------------------------------------------
// Local settings / keys handlers
// ---------------------------------------------------------------------------

function readLocalSettings(): Record<string, any> {
  try {
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(SETTINGS_STORAGE_KEY)
        : null;
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalSettings(settings: Record<string, any>): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable — settings simply do not persist
  }
}

function keysStatusBody(extra: Record<string, unknown> = {}): Record<string, unknown> {
  const configured = byokConfiguredMap();
  return {
    success: true,
    zeroCost: true,
    geminiConfigured: configured.gemini,
    groqConfigured: configured.groq,
    openRouterConfigured: configured.openrouter,
    falConfigured: false,
    hfConfigured: false,
    cloudflareAiConfigured: false,
    openAiConfigured: false,
    anthropicConfigured: false,
    deepSeekConfigured: false,
    xaiConfigured: false,
    cometApiConfigured: false,
    ...extra,
  };
}

async function parseJsonBody(init?: RequestInit): Promise<Record<string, any>> {
  try {
    if (typeof init?.body === 'string' && init.body) {
      const parsed = JSON.parse(init.body);
      return parsed && typeof parsed === 'object' ? parsed : {};
    }
  } catch {
    // fall through
  }
  return {};
}

function handleKeys(method: string, body: Record<string, any>): Response {
  if (method === 'GET') return jsonResponse(keysStatusBody());
  if (method === 'DELETE') {
    clearByokKeys();
    return jsonResponse(keysStatusBody());
  }
  // POST/PUT: store only the BYOK providers this slice supports, on this
  // device (sessionStorage) only. Other provider keys are reported as
  // ignored instead of being silently sent to a server that does not exist.
  const ignored: string[] = [];
  const mapping: Array<[string, ByokProvider]> = [
    ['geminiApiKey', 'gemini'],
    ['groqApiKey', 'groq'],
    ['openRouterApiKey', 'openrouter'],
  ];
  for (const [field, provider] of mapping) {
    if (typeof body[field] === 'string' && body[field].trim()) {
      setByokKey(provider, body[field]);
    }
  }
  for (const field of Object.keys(body)) {
    if (
      /key|token/i.test(field) &&
      !mapping.some(([mapped]) => mapped === field) &&
      body[field]
    ) {
      ignored.push(field);
    }
  }
  return jsonResponse(
    keysStatusBody({
      storedOnDeviceOnly: true,
      ...(ignored.length
        ? {
            ignoredProviders: ignored,
            notice:
              'Only Gemini, Groq and OpenRouter keys are used in zero-cost mode; other provider keys were not stored anywhere.',
          }
        : {}),
    })
  );
}

function handleSettings(
  pathname: string,
  method: string,
  body: Record<string, any>
): Response {
  if (pathname.endsWith('/reset-section')) {
    writeLocalSettings({});
    return jsonResponse({ success: true, zeroCost: true, settings: {} });
  }
  if (method === 'GET') {
    return jsonResponse(readLocalSettings());
  }
  const merged = { ...readLocalSettings(), ...body };
  writeLocalSettings(merged);
  return jsonResponse({ success: true, zeroCost: true, settings: merged });
}

// ---------------------------------------------------------------------------
// BYOK chat streaming, direct from browser to provider
// ---------------------------------------------------------------------------

interface ChatPayload {
  prompt?: string;
  context?: string;
  model?: string;
  provider?: string;
  messages?: Array<{ role?: string; content?: string }>;
}

function sseEvent(data: Record<string, unknown>): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

/** Transforms an upstream provider SSE stream into RaOne SSE events. */
function transformProviderStream(
  upstream: Response,
  provider: ByokProvider,
  model: string
): Response {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body?.getReader();
  let buffer = '';

  const extractText = (evt: any): string => {
    if (provider === 'gemini') {
      const parts = evt?.candidates?.[0]?.content?.parts;
      if (Array.isArray(parts)) {
        return parts.map((p: any) => (typeof p?.text === 'string' ? p.text : '')).join('');
      }
      return '';
    }
    const delta = evt?.choices?.[0]?.delta?.content;
    return typeof delta === 'string' ? delta : '';
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(
        encoder.encode(sseEvent({ type: 'start', source: provider, model }))
      );
      try {
        if (reader) {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() ?? '';
            for (const block of blocks) {
              for (const line of block.split('\n')) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const raw = trimmed.slice(5).trim();
                if (!raw || raw === '[DONE]') continue;
                try {
                  const text = extractText(JSON.parse(raw));
                  if (text) {
                    controller.enqueue(encoder.encode(sseEvent({ type: 'chunk', text })));
                  }
                } catch {
                  // ignore malformed provider frame
                }
              }
            }
          }
        }
        controller.enqueue(
          encoder.encode(sseEvent({ type: 'done', source: provider, model }))
        );
      } catch (err: any) {
        controller.enqueue(
          encoder.encode(
            sseEvent({
              type: 'error',
              error: `Direct ${provider} request failed: ${err?.message || 'network error'}`,
            })
          )
        );
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

async function handleChatStream(
  payload: ChatPayload,
  fetchFn: FetchFn
): Promise<Response> {
  const configured = byokConfiguredMap();
  const provider = selectByokProvider(payload.provider, configured);
  if (!provider) {
    return zeroCostUnavailableResponse('/api/chat/stream', 'chat');
  }
  const apiKey = getByokKey(provider);
  const model = resolveByokModel(provider, payload.model);
  const history = Array.isArray(payload.messages) ? payload.messages : [];
  const prompt = (payload.prompt || '').trim();
  const context = (payload.context || '').trim();

  let upstream: Response;
  try {
    if (provider === 'gemini') {
      const contents = [
        ...history
          .filter((m) => m?.content)
          .map((m) => ({
            role: m.role === 'model' || m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: String(m.content) }],
          })),
        ...(prompt ? [{ role: 'user', parts: [{ text: prompt }] }] : []),
      ];
      upstream = await fetchFn(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents,
            ...(context
              ? { systemInstruction: { parts: [{ text: context }] } }
              : {}),
          }),
        }
      );
    } else {
      const endpoint =
        provider === 'groq'
          ? 'https://api.groq.com/openai/v1/chat/completions'
          : 'https://openrouter.ai/api/v1/chat/completions';
      const messages = [
        ...(context ? [{ role: 'system', content: context }] : []),
        ...history
          .filter((m) => m?.content)
          .map((m) => ({
            role: m.role === 'model' ? 'assistant' : m.role || 'user',
            content: String(m.content),
          })),
        ...(prompt ? [{ role: 'user', content: prompt }] : []),
      ];
      upstream = await fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, messages, stream: true }),
      });
    }
  } catch (err: any) {
    return jsonResponse(
      {
        success: false,
        error: `Could not reach ${provider} directly from your browser (${err?.message || 'network error'}). Check your connection and key.`,
        code: 'BYOK_PROVIDER_UNREACHABLE',
        zeroCost: true,
      },
      502
    );
  }

  if (!upstream.ok) {
    // Surface the provider's status without echoing the key or raw body.
    return jsonResponse(
      {
        success: false,
        error:
          upstream.status === 401 || upstream.status === 403
            ? `Your ${provider} API key was rejected (${upstream.status}). Check the key in Settings.`
            : upstream.status === 429
              ? `Your ${provider} free-tier quota is exhausted for now (429). Try again later or use another provider key.`
              : `${provider} returned an error (${upstream.status}).`,
        code: 'BYOK_PROVIDER_ERROR',
        zeroCost: true,
      },
      upstream.status === 429 ? 429 : 502
    );
  }

  return transformProviderStream(upstream, provider, model);
}

// ---------------------------------------------------------------------------
// Entry point used by authFetch
// ---------------------------------------------------------------------------

export async function handleZeroCostApiRequest(
  pathWithQuery: string,
  init: RequestInit | undefined,
  fetchFn: FetchFn
): Promise<Response> {
  const pathname = pathWithQuery.split('?')[0];
  const method = (init?.method || 'GET').toUpperCase();
  const body = method === 'GET' || method === 'HEAD' ? {} : await parseJsonBody(init);

  if (pathname === '/api/chat/stream' && method === 'POST') {
    return handleChatStream(body as ChatPayload, fetchFn);
  }
  if (pathname === '/api/keys') {
    return handleKeys(method, body);
  }
  if (
    pathname === '/api/user/settings' ||
    pathname === '/api/user/settings/reset-section'
  ) {
    return handleSettings(pathname, method, body);
  }
  if (pathname === '/api/user/plan' && method === 'GET') {
    return jsonResponse({
      success: true,
      zeroCost: true,
      plan: 'free',
      creditsBalance: 0,
      notice: 'Zero-cost mode: free plan with your own API key. No billing.',
    });
  }
  return zeroCostUnavailableResponse(pathname);
}
