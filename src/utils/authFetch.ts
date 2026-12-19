import { auth } from '../lib/firebase.ts';
import { getDemoAccessToken, clearDemoSession } from '../lib/demoSession.ts';
import { getApiBaseUrl } from './api.ts';
import { isZeroCostMode } from './backendMode.ts';
import { handleZeroCostApiRequest } from './apiRouter.ts';

let installed = false;

export async function getActiveAuthToken(): Promise<string | null> {
  if (auth) {
    try {
      const authAny = auth as any;
      if (typeof authAny.authStateReady === 'function') {
        await Promise.race([
          authAny.authStateReady(),
          new Promise<void>((resolve) => setTimeout(resolve, 2500)),
        ]);
      }
      if (auth.currentUser) {
        const token = await auth.currentUser.getIdToken();
        if (token) return token;
      }
    } catch {
      // fall through to demo token check
    }
  }
  return getDemoAccessToken() || null;
}

/**
 * Installs a global fetch wrapper for `/api/*` requests that:
 * 1. Rewrites relative `/api/*` paths to `VITE_API_BASE_URL` when deployed separately.
 * 2. Attaches the active Firebase ID token (`Authorization: Bearer <idToken>`) or
 *    in-memory signed Demo Session token whenever authenticated.
 */
export function installAuthenticatedApiFetch(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const originalFetch = window.fetch.bind(window);
  const apiBaseUrl = getApiBaseUrl();

  const wrappedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let targetInput: RequestInfo | URL = input;
    let isApiRequest = false;

    if (typeof input === 'string') {
      if (input.startsWith('/api')) {
        isApiRequest = true;
        if (apiBaseUrl) {
          targetInput = `${apiBaseUrl}${input}`;
        }
      } else if (apiBaseUrl && input.startsWith(apiBaseUrl) && input.slice(apiBaseUrl.length).startsWith('/api')) {
        isApiRequest = true;
      }
    } else if (input instanceof Request) {
      try {
        const parsed = new URL(input.url, window.location.origin);
        if (
          parsed.pathname.startsWith('/api') &&
          (parsed.origin === window.location.origin || (apiBaseUrl && input.url.startsWith(apiBaseUrl)))
        ) {
          isApiRequest = true;
          if (apiBaseUrl && parsed.origin === window.location.origin) {
            targetInput = new Request(`${apiBaseUrl}${parsed.pathname}${parsed.search}`, input);
          }
        }
      } catch {
        // ignore URL parse error
      }
    } else if (input instanceof URL) {
      if (
        input.pathname.startsWith('/api') &&
        (input.origin === window.location.origin || (apiBaseUrl && input.origin === new URL(apiBaseUrl).origin))
      ) {
        isApiRequest = true;
        if (apiBaseUrl && input.origin === window.location.origin) {
          targetInput = `${apiBaseUrl}${input.pathname}${input.search}`;
        }
      }
    }

    if (!isApiRequest) {
      return originalFetch(targetInput, init);
    }

    if (isZeroCostMode()) {
      // No backend behind Hosting: answer /api/* locally (BYOK chat,
      // device-only keys/settings, typed-unavailable for the rest).
      // Never fetch /api/* from Hosting — it returns 200 + index.html.
      let pathWithQuery = '/api';
      let effectiveInit: RequestInit | undefined = init;
      if (typeof input === 'string') {
        const base = getApiBaseUrl();
        pathWithQuery = base && input.startsWith(base) ? input.slice(base.length) : input;
      } else if (input instanceof Request) {
        const parsed = new URL(input.url, window.location.origin);
        pathWithQuery = `${parsed.pathname}${parsed.search}`;
        if (!effectiveInit) {
          effectiveInit = {
            method: input.method,
            headers: input.headers,
            body:
              input.method === 'GET' || input.method === 'HEAD'
                ? undefined
                : await input.clone().text().catch(() => undefined),
          };
        }
      } else if (input instanceof URL) {
        pathWithQuery = `${input.pathname}${input.search}`;
      }
      return handleZeroCostApiRequest(pathWithQuery, effectiveInit, (url, fetchInit) =>
        originalFetch(url, fetchInit)
      );
    }

    const headers = new Headers(
      init?.headers ?? (targetInput instanceof Request ? targetInput.headers : undefined)
    );

    let usedDemoToken = false;
    if (!headers.has('Authorization')) {
      if (auth) {
        try {
          const authAny = auth as any;
          if (typeof authAny.authStateReady === 'function') {
            await Promise.race([
              authAny.authStateReady(),
              new Promise<void>((resolve) => setTimeout(resolve, 2500)),
            ]);
          }
          if (auth.currentUser) {
            const token = await auth.currentUser.getIdToken();
            if (token) {
              headers.set('Authorization', `Bearer ${token}`);
            }
          }
        } catch {
          // Proceed to check demo token if Firebase refresh transiently fails
        }
      }
      if (!headers.has('Authorization')) {
        const demoToken = getDemoAccessToken();
        if (demoToken) {
          headers.set('Authorization', `Bearer ${demoToken}`);
          usedDemoToken = true;
        }
      }
    }

    const nextInit: RequestInit = {
      ...init,
      headers,
    };

    const response = await originalFetch(targetInput, nextInit);
    if (usedDemoToken && response.status === 401) {
      clearDemoSession();
    }
    return response;
  };

  try {
    window.fetch = wrappedFetch;
  } catch {
    try {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        configurable: true,
        writable: true,
      });
    } catch {
      // Proceed without fetch wrapper if window.fetch is non-configurable
    }
  }
}
