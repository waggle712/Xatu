import { NextResponse } from 'next/server';
import { API_BASE } from '@/lib/server/config';

/** Public category list (for commission rules). */
export async function GET() {
  const res = await fetch(`${API_BASE}/categories`, { cache: 'no-store' });
  return new NextResponse(await res.text(), {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  });
}
