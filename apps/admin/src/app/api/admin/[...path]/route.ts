import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { fetchFor } from '@/lib/server/client-ip';
import { API_BASE, SESSION_COOKIE } from '@/lib/server/config';
import { buildProxyRequest } from '@/lib/server/proxy';

type Ctx = { params: Promise<{ path: string[] }> };

/** Every console call to the API goes through here, with the session from the cookie. */
async function handle(req: Request, ctx: Ctx) {
  const jar = await cookies();
  const url = new URL(req.url);
  const r = buildProxyRequest({
    apiBase: API_BASE,
    host: req.headers.get('host') ?? '',
    method: req.method,
    path: ['admin', ...(await ctx.params).path],
    search: url.search,
    headers: req.headers,
    body: req.method === 'GET' ? undefined : await req.text(),
    token: jar.get(SESSION_COOKIE)?.value,
  });
  if (!r.ok) {
    return NextResponse.json({ error: { code: r.error, message: r.error } }, { status: r.status });
  }
  // Closing the page also closes a live connection behind it.
  const res = await fetchFor(req)(r.url, { ...r.init, cache: 'no-store', signal: req.signal });
  // Signed out on the API (idle 30 min, 12 h cap, revoked): drop the cookie too.
  if (res.status === 401) jar.delete(SESSION_COOKIE);
  // Passed on as it comes: live updates never end, and a file must arrive byte for byte.
  return new NextResponse(res.status === 204 ? null : res.body, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}

export const GET = handle;
export const POST = handle;
