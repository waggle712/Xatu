import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  API_BASE,
  cookieOptions,
  PENDING_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE,
} from '@/lib/server/config';
import { fetchFor } from '@/lib/server/client-ip';
import { finishSignIn, type PendingSignIn } from '@/lib/server/login';
import { sameOrigin } from '@/lib/server/origin';

/** Step 2: the authenticator code → the console session (httpOnly cookie). */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ message: 'Bad origin.' }, { status: 403 });
  const jar = await cookies();
  let pending: PendingSignIn | null;
  try {
    pending = JSON.parse(jar.get(PENDING_COOKIE)?.value ?? 'null') as PendingSignIn | null;
  } catch {
    pending = null;
  }
  if (!pending?.accessToken) {
    return NextResponse.json({ message: 'Start again with your phone.' }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { code?: unknown };
  const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : '';
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ message: 'Enter the 6-digit code.' }, { status: 400 });
  }
  const r = await finishSignIn({ apiBase: API_BASE, pending, code, fetch: fetchFor(req) });
  if (!r.ok) return NextResponse.json({ message: r.message }, { status: r.status });
  jar.delete(PENDING_COOKIE);
  const maxAge = Math.min(
    SESSION_MAX_AGE,
    Math.max(60, Math.floor((new Date(r.expiresAt).getTime() - Date.now()) / 1000)),
  );
  jar.set(SESSION_COOKIE, r.token, cookieOptions(maxAge));
  return NextResponse.json({ role: r.role });
}
