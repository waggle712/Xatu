import { randomUUID } from 'expo-crypto';
import { apiErrorSchema, type AuthSession } from '@xatu/shared';
import { useSession } from '../store/session';
import { DEMO_MODE } from '../demo/config';
import { DemoError, demoRequest } from '../demo/server';
import { API_URL } from './config';
import { readSecure, writeSecure } from './secure';

/** An error returned by the API in the standard { error: { code, message } } shape. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** The request never reached the API (offline, DNS, server down). */
export class NetworkError extends Error {}

/** Longest wait for one answer, on a slow connection too. */
export const REQUEST_TIMEOUT_MS = 30_000;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /**
   * Attach the access token and refresh it when needed. Default true. 'optional': a public page
   * that says more to its owner (did I like this reel?), so a guest asks without a token.
   */
  auth?: boolean | 'optional';
  headers?: Record<string, string>;
}

async function rawRequest<T>(
  path: string,
  options: RequestOptions,
  accessToken?: string | null,
): Promise<T> {
  // UI testing builds: answered by the in-app demo backend (no server, no real money).
  if (DEMO_MODE) {
    try {
      const answer: unknown = await demoRequest(
        options.method ?? 'GET',
        path,
        options.body as Record<string, unknown> | undefined,
      );
      // A copy, as over the network: the demo server changes its own objects in place, and a
      // screen holding the same object would never see the change.
      return (answer === undefined ? undefined : JSON.parse(JSON.stringify(answer))) as T;
    } catch (err) {
      if (err instanceof DemoError)
        throw new ApiRequestError(err.status, err.code, err.message, err.details);
      throw err;
    }
  }
  // A stalled mobile connection would otherwise leave the screen loading for ever.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  let json: unknown;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    if (res.status === 204) return undefined as T;
    // A good answer cut off half way is a network problem, never an empty result.
    if (res.ok) {
      const text = await res.text();
      json = text ? JSON.parse(text) : null;
    } else {
      json = await res.json().catch(() => null);
    }
  } catch (err) {
    throw new NetworkError(err instanceof Error ? err.message : 'Network request failed');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const parsed = apiErrorSchema.safeParse(json);
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      throw new ApiRequestError(res.status, code, message, details);
    }
    throw new ApiRequestError(res.status, 'unknown', `Request failed with ${res.status}`);
  }
  return json as T;
}

let refreshing: Promise<string | null> | null = null;

/**
 * A secret made on this phone and sent with every renewal. When the answer is lost on a weak
 * network the old token is sent again, and this shows the server that it is the same phone.
 */
async function loginKey(): Promise<string> {
  const saved = await readSecure('loginKey');
  if (saved) return saved;
  const key = randomUUID();
  await writeSecure('loginKey', key).catch(() => undefined);
  return key;
}

/** Single-flight refresh: concurrent 401s share one /auth/refresh call. */
async function refreshAccessToken(): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await readSecure('refreshToken');
      if (!refreshToken) return null;
      const session = await rawRequest<AuthSession>('/auth/refresh', {
        method: 'POST',
        headers: { 'X-Login-Key': await loginKey() },
        body: { refreshToken },
        auth: false,
      });
      await useSession.getState().updateTokens(session);
      return session.accessToken;
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        await useSession.getState().signOut();
        return null;
      }
      throw err;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (
    options.auth === false ||
    (options.auth === 'optional' && useSession.getState().status !== 'signedIn')
  )
    return rawRequest<T>(path, options);

  const { accessToken, accessTokenExpiresAt } = useSession.getState();
  // Refresh a little before expiry so requests don't fail mid-flight.
  let token =
    accessToken && accessTokenExpiresAt - Date.now() > 30_000
      ? accessToken
      : await refreshAccessToken();
  if (!token) throw new ApiRequestError(401, 'unauthorized', 'Please sign in again.');
  try {
    return await rawRequest<T>(path, options, token);
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 401) {
      token = await refreshAccessToken();
      if (!token) throw err;
      return rawRequest<T>(path, options, token);
    }
    throw err;
  }
}
