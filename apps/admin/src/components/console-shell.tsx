'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type AdminRoute, staffMay } from '@xatu/shared';
import { apiGet } from '@/lib/client/api';
import { type Me, StaffContext } from './staff-context';

const NAV: { href: string; label: string; route: AdminRoute }[] = [
  { href: '/', label: 'Home', route: 'GET /admin/me' },
  { href: '/users', label: 'Users', route: 'GET /admin/users' },
  { href: '/sellers', label: 'Sellers', route: 'GET /admin/sellers' },
  { href: '/kyc', label: 'KYC queue', route: 'GET /admin/kyc' },
  { href: '/products', label: 'Product moderation', route: 'GET /admin/products' },
  { href: '/orders', label: 'Orders and refunds', route: 'GET /admin/orders' },
  { href: '/disputes', label: 'Disputes', route: 'GET /admin/disputes' },
  { href: '/reports', label: 'Reports', route: 'GET /admin/reports' },
  { href: '/reels', label: 'Reels', route: 'GET /admin/reels' },
  { href: '/grievances', label: 'Grievances', route: 'GET /admin/grievances' },
  { href: '/settlements', label: 'Settlements', route: 'GET /admin/settlements' },
  { href: '/reconciliation', label: 'Reconciliation', route: 'GET /admin/reconciliation' },
  { href: '/commission', label: 'Commission', route: 'GET /admin/commission' },
  { href: '/flags', label: 'Features and kill switches', route: 'GET /admin/flags' },
  { href: '/growth', label: 'Growth features', route: 'GET /admin/custom-requests/metrics' },
  { href: '/festivals', label: 'Festivals', route: 'GET /admin/festivals' },
  { href: '/audit', label: 'Audit log', route: 'GET /admin/audit' },
];

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const path = usePathname();

  useEffect(() => {
    apiGet<Me>('me')
      .then(setMe)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login');
  }

  if (error) {
    return (
      <main className="main" role="alert">
        <p className="error">{error}</p>
        <button onClick={() => window.location.reload()}>Try again</button>
      </main>
    );
  }
  if (!me) {
    return (
      <main className="main" aria-live="polite">
        <p className="muted">Loading…</p>
      </main>
    );
  }
  return (
    <StaffContext.Provider value={me}>
      <div className="shell">
        <nav className="nav" aria-label="Console">
          <p className="muted">
            {me.name ?? me.phone}
            <br />
            <span className="badge">{me.role.replace('_', ' ')}</span>
          </p>
          {NAV.filter((n) => staffMay(me.role, n.route)).map((n) => (
            <Link key={n.href} href={n.href} aria-current={path === n.href ? 'page' : undefined}>
              {n.label}
            </Link>
          ))}
          <button onClick={() => void signOut()} style={{ marginTop: '1rem', width: '100%' }}>
            Sign out
          </button>
        </nav>
        <main className="main">{children}</main>
      </div>
    </StaffContext.Provider>
  );
}
