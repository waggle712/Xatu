import { describe, expect, it } from 'vitest';
import type { STAFF_ROLES } from '@xatu/shared';
import { ADMIN_ROUTE_ROLES, type AdminCounts, staffMay } from '@xatu/shared';
import { attention, closedPage, NAV, pageOf, PAGES } from './nav';

const none: AdminCounts = {
  kyc: null,
  products: null,
  reels: null,
  disputes: {},
  reports: null,
  grievances: null,
  sellers: {},
  orders: {},
  refunds: { toApprove: 0, notSent: 0 },
  settlements: null,
  reconciliation: null,
  commissionProposals: null,
};

describe('menu', () => {
  it('keeps every page the console had before, once each', () => {
    const hrefs = PAGES.map((p) => p.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/',
        '/users',
        '/sellers',
        '/kyc',
        '/products',
        '/orders',
        '/disputes',
        '/reports',
        '/reels',
        '/grievances',
        '/settlements',
        '/reconciliation',
        '/commission',
        '/flags',
        '/growth',
        '/festivals',
        '/audit',
      ]),
    );
  });
  it('asks a real staff route for every page, so each role only sees its own', () => {
    for (const p of PAGES) expect(ADMIN_ROUTE_ROLES).toHaveProperty([p.route]);
    const seen = (role: (typeof STAFF_ROLES)[number]) =>
      PAGES.filter((p) => staffMay(role, p.route)).map((p) => p.href);
    expect(seen('finance')).not.toContain('/users');
    expect(seen('finance')).not.toContain('/kyc');
    expect(seen('support')).not.toContain('/settlements');
    expect(seen('ops')).not.toContain('/staff');
    expect(seen('super_admin')).toHaveLength(PAGES.length);
  });
  it('closes a page only to the roles that may not open it', () => {
    expect(closedPage('/kyc', 'support')?.label).toBe('KYC verification');
    expect(closedPage('/kyc', 'ops')).toBeUndefined();
    expect(closedPage('/', 'support')).toBeUndefined();
  });
  it('finds the page of a detail address, and nothing for an unknown one', () => {
    expect(pageOf('/orders/123')?.href).toBe('/orders');
    expect(pageOf('/')?.href).toBe('/');
    expect(pageOf('/ordersx')).toBeUndefined();
  });
});

describe('what needs attention', () => {
  it('is empty when nothing waits or the role may not know', () => {
    expect(attention(none)).toEqual([]);
    for (const p of NAV.flatMap((g) => g.items)) expect(p.waiting?.(none) ?? 0).toBe(0);
  });
  it('puts late grievances and unsent refunds first, in plain words', () => {
    const rows = attention({
      ...none,
      refunds: { toApprove: 1, notSent: 2 },
      grievances: { open: 1, late: 1 },
      kyc: { submitted: 2, in_review: 1 },
    });
    expect(rows.map((r) => r.text)).toEqual([
      '1 grievance is past its deadline',
      '2 refunds have not reached the buyers',
      '1 refund waits for approval',
      '3 makers wait for KYC',
      '1 grievance is new',
    ]);
  });
});
