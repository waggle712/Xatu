import { describe, expect, it } from 'vitest';
import {
  type Access,
  ADMIN_ROUTE_ROLES,
  type AdminCounts,
  PEOPLE_ROUTES,
  type StaffRole,
} from '@xatu/shared';
import { homeOf } from '@/lib/client/access';
import { attention, closedPage, NAV, opens, pageOf, PAGES } from './nav';

const staff = (role: StaffRole | null, over: Partial<Access> = {}): Access => ({
  role,
  employeeId: null,
  leads: false,
  grants: [],
  ...over,
});
const employee = (over: Partial<Access> = {}) => staff(null, { employeeId: 'e1', ...over });
const seen = (me: Access) => PAGES.filter((p) => opens(me, p)).map((p) => p.href);

const none: AdminCounts = {
  kyc: null,
  products: null,
  reels: null,
  collections: null,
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
  it('asks a real route for every page, so each person only sees their own', () => {
    for (const p of PAGES)
      expect({ ...ADMIN_ROUTE_ROLES, ...PEOPLE_ROUTES }).toHaveProperty([p.route]);
    expect(seen(staff('finance'))).not.toContain('/users');
    expect(seen(staff('finance'))).not.toContain('/kyc');
    expect(seen(staff('support'))).not.toContain('/settlements');
    expect(seen(staff('ops'))).not.toContain('/staff');
    // Everything, except the page with their own tasks: that needs an employee record.
    expect(seen(staff('super_admin'))).toHaveLength(PAGES.length - 1);
    expect(seen(staff('super_admin', { employeeId: 'e1' }))).toHaveLength(PAGES.length);
  });
  it('shows an employee the team pages and nothing of the marketplace', () => {
    const plain = seen(employee());
    expect(plain.filter((h) => !h.startsWith('/people'))).toEqual(['/settings']);
    expect(plain).toContain('/people/my-tasks');
    for (const h of ['/people/tasks', '/people/hiring', '/people/reports', '/people/settings'])
      expect(plain).not.toContain(h);
    expect(homeOf(employee())).toBe('/people');
    expect(homeOf(staff('support'))).toBe('/');
  });
  it('opens more to a lead, a head and a holder of a finance permission', () => {
    expect(seen(employee({ leads: true }))).toContain('/people/tasks');
    const head = employee({ grants: [{ permission: 'people.reports.view', departmentId: 'd1' }] });
    expect(seen(head)).toContain('/people/reports');
    const viewer = employee({
      grants: [{ permission: 'finance.settlements.view', departmentId: null }],
    });
    expect(seen(viewer)).toContain('/settlements');
    expect(seen(viewer)).not.toContain('/reconciliation');
  });
  it('keeps the team pages from a marketplace admin who is not in the team', () => {
    expect(seen(staff('admin')).filter((h) => h.startsWith('/people'))).toEqual([]);
  });
  it('closes a page only to the roles that may not open it', () => {
    expect(closedPage('/kyc', staff('support'))?.label).toBe('KYC verification');
    expect(closedPage('/kyc', staff('ops'))).toBeUndefined();
    expect(closedPage('/', staff('support'))).toBeUndefined();
  });
  it('finds the page of a detail address, and nothing for an unknown one', () => {
    expect(pageOf('/orders/123')?.href).toBe('/orders');
    expect(pageOf('/')?.href).toBe('/');
    expect(pageOf('/people')?.href).toBe('/people');
    expect(pageOf('/people/tasks/123')?.href).toBe('/people/tasks');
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
