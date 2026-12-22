import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { fetchFor } from '@/lib/server/client-ip';
import { API_BASE, SESSION_COOKIE } from '@/lib/server/config';
import { sameOrigin } from '@/lib/server/origin';

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ message: 'Bad origin.' }, { status: 403 });
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await fetchFor(req)(`${API_BASE}/admin/auth/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
  jar.delete(SESSION_COOKIE);
  return new NextResponse(null, { status: 204 });
}
