/**
 * Zero-cost backend mode (2026-12-19).
 *
 * Production Hosting serves only the SPA shell — there is no Cloud Run
 * backend behind `/api/*` any more. `VITE_BACKEND_MODE=zero-cost` (set by
 * the deploy workflow) makes that explicit; production builds default to
 * zero-cost so a missing env var can never resurrect calls to a dead
 * origin, while local dev keeps talking to `server.ts`.
 *
 * In zero-cost mode the only AI path is BYOK: the user pastes their own
 * free Gemini / Groq / OpenRouter key, it is kept in sessionStorage on
 * this device only (never sent to any RaOne server — there is none),
 * and the browser calls the provider directly.
 */

export type BackendMode = 'zero-cost' | 'server';
export type ByokProvider = 'gemini' | 'groq' | 'openrouter';

export const BYOK_PROVIDERS: ByokProvider[] = ['gemini', 'groq', 'openrouter'];

const BYOK_STORAGE_PREFIX = 'raone_byok_key_';

function viteEnv(): Record<string, string | undefined> {
  try {
    return ((import.meta as any).env ?? {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

export function resolveBackendMode(
  configured: string | undefined,
  isProduction: boolean
): BackendMode {
  const value = (configured || '').trim().toLowerCase();
  if (value === 'zero-cost') return 'zero-cost';
  if (value === 'server') return 'server';
  return isProduction ? 'zero-cost' : 'server';
}

export function getBackendMode(): BackendMode {
  const env = viteEnv();
  return resolveBackendMode(env.VITE_BACKEND_MODE, Boolean((env as any).PROD));
}

export function isZeroCostMode(): boolean {
  return getBackendMode() === 'zero-cost';
}

// ---------------------------------------------------------------------------
// BYOK key vault — sessionStorage only, device-only, never logged.
// ---------------------------------------------------------------------------

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

export function getByokKey(provider: ByokProvider): string {
  try {
    return sessionStore()?.getItem(BYOK_STORAGE_PREFIX + provider)?.trim() || '';
  } catch {
    return '';
  }
}

export function setByokKey(provider: ByokProvider, key: string): void {
  try {
    const trimmed = (key || '').trim();
    if (trimmed) {
      sessionStore()?.setItem(BYOK_STORAGE_PREFIX + provider, trimmed);
    } else {
      sessionStore()?.removeItem(BYOK_STORAGE_PREFIX + provider);
    }
  } catch {
    // storage unavailable (private mode etc.) — key simply is not kept
  }
}

export function clearByokKeys(): void {
  for (const provider of BYOK_PROVIDERS) setByokKey(provider, '');
}

export function hasAnyByokKey(): boolean {
  return BYOK_PROVIDERS.some((provider) => Boolean(getByokKey(provider)));
}

export function byokConfiguredMap(): Record<ByokProvider, boolean> {
  return {
    gemini: Boolean(getByokKey('gemini')),
    groq: Boolean(getByokKey('groq')),
    openrouter: Boolean(getByokKey('openrouter')),
  };
}

// ---------------------------------------------------------------------------
// Capability flags — UI hides/disables by flag, not by failed request.
// ---------------------------------------------------------------------------

export interface BackendCapabilities {
  mode: BackendMode;
  /** True when a real server answers /api/* (local dev only now). */
  serverBackend: boolean;
  chat: 'byok' | 'server' | 'off';
  billing: 'off' | 'server';
  mediaGeneration: 'off' | 'server';
  musicGeneration: 'off' | 'server';
  videoGeneration: 'off' | 'server';
  voiceClone: 'off' | 'server';
  demoPasscode: 'off' | 'server';
  tenantData: 'off' | 'server';
}

export function getCapabilities(): BackendCapabilities {
  if (!isZeroCostMode()) {
    return {
      mode: 'server',
      serverBackend: true,
      chat: 'server',
      billing: 'server',
      mediaGeneration: 'server',
      musicGeneration: 'server',
      videoGeneration: 'server',
      voiceClone: 'server',
      demoPasscode: 'server',
      tenantData: 'server',
    };
  }
  return {
    mode: 'zero-cost',
    serverBackend: false,
    chat: hasAnyByokKey() ? 'byok' : 'off',
    billing: 'off',
    mediaGeneration: 'off',
    musicGeneration: 'off',
    videoGeneration: 'off',
    voiceClone: 'off',
    demoPasscode: 'off',
    tenantData: 'off',
  };
}

// ---------------------------------------------------------------------------
// /api/* feature classification for typed-unavailable responses.
// ---------------------------------------------------------------------------

export type ApiFeature =
  | 'chat'
  | 'billing'
  | 'media-generation'
  | 'music-generation'
  | 'video-generation'
  | 'voice'
  | 'keys'
  | 'settings'
  | 'data'
  | 'other';

export function classifyApiPath(pathname: string): ApiFeature {
  const path = pathname.toLowerCase();
  if (path.startsWith('/api/chat')) return 'chat';
  if (path.startsWith('/api/billing') || path === '/api/user/plan') return 'billing';
  if (
    path.startsWith('/api/audio') ||
    path.includes('/music') ||
    path.includes('suno')
  ) {
    return 'music-generation';
  }
  if (
    path.startsWith('/api/motion') ||
    path.includes('/cinema') ||
    path.includes('/video')
  ) {
    return 'video-generation';
  }
  if (
    path.startsWith('/api/vision') ||
    path.includes('/image') ||
    path.includes('upscale')
  ) {
    return 'media-generation';
  }
  if (path.includes('/voice') || path.includes('clone') || path.includes('/tts')) {
    return 'voice';
  }
  if (path.startsWith('/api/keys')) return 'keys';
  if (path.startsWith('/api/user/settings') || path.startsWith('/api/settings')) {
    return 'settings';
  }
  if (
    path.startsWith('/api/conversations') ||
    path.startsWith('/api/projects') ||
    path.startsWith('/api/library') ||
    path.startsWith('/api/uploads') ||
    path.startsWith('/api/studio') ||
    path.startsWith('/api/documents')
  ) {
    return 'data';
  }
  return 'other';
}

export function unavailableMessage(feature: ApiFeature): string {
  switch (feature) {
    case 'chat':
      return 'Chat needs your own free API key in zero-cost mode. Add a free Gemini, Groq or OpenRouter key in Settings — it stays on this device only.';
    case 'billing':
      return 'Billing and paid plans are not available in zero-cost mode. RaOne AI is free with your own API key.';
    case 'media-generation':
      return 'Image generation is not available in zero-cost mode yet.';
    case 'music-generation':
      return 'Music generation is not available in zero-cost mode yet.';
    case 'video-generation':
      return 'Video generation is not available in zero-cost mode yet.';
    case 'voice':
      return 'Voice cloning / server voice features are not available in zero-cost mode yet.';
    case 'data':
      return 'This saved-data feature needs the old server backend and is not available in zero-cost mode yet. Nothing was sent anywhere.';
    default:
      return 'This feature needs the old server backend and is not available in zero-cost mode yet.';
  }
}
