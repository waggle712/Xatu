import { isIP } from 'node:net';

/**
 * `fetch` for calls to the API on behalf of this visitor. Without their address every staff
 * member (and any stranger trying to sign in) would share the console's one rate limit, so a
 * stranger could lock everyone out. Only the last address is used: that is the one our own
 * proxy added, and the API trusts exactly one hop (TRUST_PROXY=1).
 */
export function fetchFor(req: Request, send: typeof fetch = fetch): typeof fetch {
  const ip = req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() ?? '';
  return (url, init) => {
    const headers = new Headers(init?.headers);
    headers.delete('x-forwarded-for');
    if (isIP(ip)) headers.set('x-forwarded-for', ip);
    return send(url, { ...init, headers });
  };
}
