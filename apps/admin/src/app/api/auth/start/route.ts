import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  API_BASE,
  cookieOptions,
  PENDING_COOKIE,
  PENDING_MAX_AGE,
  PRODUCTION,
} from '@/lib/server/config';
import { fetchFor } from '@/lib/server/client-ip';
import { startSignIn } from '@/lib/server/login';
import { sameOrigin } from '@/lib/server/origin';

/** Step 1: phone sign-in → authenticator setup or code request. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ message: 'Bad origin.' }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { firebaseIdToken?: unknown };
  if (typeof body.firebaseIdToken !== 'string' || !body.firebaseIdToken) {
    return NextResponse.json({ message: 'Sign in with your phone first.' }, { status: 400 });
  }
  const r = await startSignIn({
    apiBase: API_BASE,
    firebaseIdToken: body.firebaseIdToken,
    production: PRODUCTION,
    fetch: fetchFor(req),
  });
  if (!r.ok) return NextResponse.json({ message: r.message }, { status: r.status });
  (await cookies()).set(PENDING_COOKIE, JSON.stringify(r.pending), cookieOptions(PENDING_MAX_AGE));
  return NextResponse.json(
    r.step === 'enrol'
      ? { step: 'enrol', secret: r.secret, otpauthUri: r.otpauthUri }
      : { step: 'code' },
  );
}
