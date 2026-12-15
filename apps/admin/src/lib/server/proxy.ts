import { ADMIN_SIGN_IN_ROUTES } from '@xatu/shared';

/** Request headers the console may pass on to the API; everything else is dropped. */
const FORWARDED = ['idempotency-key', 'x-admin-background', 'content-type'];
const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;
const SIGN_IN_PATHS = new Set(ADMIN_SIGN_IN_ROUTES.map((r) => r.split(' ')[1]));

export type ProxyResult =
  { ok: true; url: string; init: RequestInit } | { ok: false; status: number; error: string };

/**
 * Turns a browser call to /api/admin/... into the API request (pure, so it can be tested).
 * Only /admin staff routes (never the sign-in ones), the session from the httpOnly cookie as
 * the Bearer token, and changes only from this console's own origin (with SameSite=Strict).
 */
export function buildProxyRequest(input: {
  apiBase: string;
  host: string;
  method: string;
  path: string[];
  search: string;
  headers: Headers;
  body: string | undefined;
  token: string | undefined;
}): ProxyResult {
  const { path } = input;
  if (path[0] !== 'admin' || path.length < 2 || !path.every((s) => SAFE_SEGMENT.test(s))) {
    return { ok: false, status: 404, error: 'not_found' };
  }
  const apiPath = `/${path.join('/')}`;
  if (SIGN_IN_PATHS.has(apiPath)) return { ok: false, status: 404, error: 'not_found' };

  const method = input.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') {
    const origin = input.headers.get('origin');
    let sameSite: boolean;
    try {
      sameSite = !!origin && new URL(origin).host === input.host;
    } catch {
      sameSite = false;
    }
    if (!sameSite) return { ok: false, status: 403, error: 'bad_origin' };
  }
  if (!input.token) return { ok: false, status: 401, error: 'signed_out' };

  const headers = new Headers();
  for (const name of FORWARDED) {
    const v = input.headers.get(name);
    if (v) headers.set(name, v);
  }
  headers.set('authorization', `Bearer ${input.token}`);
  return {
    ok: true,
    url: `${input.apiBase}${apiPath}${input.search}`,
    init: { method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : input.body },
  };
}
