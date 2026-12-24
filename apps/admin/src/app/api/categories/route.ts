import { NextResponse } from 'next/server';
import { fetchFor } from '@/lib/server/client-ip';
import { API_BASE } from '@/lib/server/config';

/** Public category list (for commission rules). */
export async function GET(req: Request) {
  const res = await fetchFor(req)(`${API_BASE}/categories`, { cache: 'no-store' });
  return new NextResponse(await res.text(), {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  });
}
