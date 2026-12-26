import type { INestApplication } from '@nestjs/common';
import {
  ADMIN_ROUTE_ROLES,
  type AdminRoute,
  mayPeople,
  PEOPLE_ROUTES,
  type PeopleRoute,
  type Permission,
  PERMISSION_OPENS,
} from '@xatu/shared';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearRateLimits, createTestApp } from './support/app.js';
import { company } from './support/people.js';
import { openStream, registeredRoutes } from './support/routes.js';

type Company = ReturnType<typeof company>;

/**
 * Who may reach which people route, and that an employee without a marketplace role reaches
 * nothing of the marketplace. Uses the real sign-in (phone code + authenticator).
 */
describe('People routes: who may call what (e2e)', () => {
  let app: INestApplication;
  let c: Company;
  let owner: { token: string };
  let plain: { token: string };

  beforeAll(async () => {
    ({ app } = await createTestApp());
    c = company(app);
    owner = await c.staff();
    plain = await c.employee();
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const call = (route: string, token: string) => {
    const [method, path] = route.split(' ') as [string, string];
    // The live updates never end by themselves, so only their first line is read.
    if (path.endsWith('/stream')) return openStream(app, token);
    const url = path.replace(/:[A-Za-z]+/g, () => randomUUID());
    const r = c.http();
    return (method === 'GET' ? r.get(url) : r.post(url).send({}))
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID());
  };

  it('every people route has a rule, and every rule a route', () => {
    const real = registeredRoutes(app).filter((r) => r.split(' ')[1]!.startsWith('/admin/people'));
    expect(real.sort()).toEqual(Object.keys(PEOPLE_ROUTES).sort());
  });

  it('follows the rules for a plain employee, a marketplace admin and the owner', async () => {
    // A marketplace admin who is not on the team list has no say in people matters.
    const admin = await c.staff('admin');
    for (const [route, need] of Object.entries(PEOPLE_ROUTES)) {
      expect((await call(route, 'adm_nonsense')).status, route).toBe(401);
      expect((await call(route, admin.token)).status, `${route} as admin`).toBe(403);
      const mine = (await call(route, plain.token)).status;
      if (need === 'team') expect([401, 403], `${route} as employee`).not.toContain(mine);
      else expect(mine, `${route} as employee`).toBe(403);
      expect([401, 403], `${route} as owner`).not.toContain(
        (await call(route, owner.token)).status,
      );
    }
  });

  /** Who may change something in engineering may also read it; costs stay apart. */
  const comesWith = (need: string, p: Permission) =>
    (need === 'eng.view' && p.startsWith('eng.') && !p.startsWith('eng.costs')) ||
    (need === 'eng.costs.view' && p === 'eng.costs.manage');

  // One test for each permission: together they are thousands of calls, too many for one time limit.
  const wanted = [
    ...new Set(
      Object.values(PEOPLE_ROUTES)
        .filter((n) => n !== 'team' && n !== 'super_admin')
        .map((n) => n.replace('lead or ', '')),
    ),
  ] as Permission[];

  it('knows the permissions that open a route', () => {
    expect(wanted.length).toBeGreaterThan(10);
  });

  it.each(wanted)('opens a permission route only to its holder: %s', async (p) => {
    const holder = await c.employee({ grants: [{ permission: p, departmentId: null }] });
    for (const [route, need] of Object.entries(PEOPLE_ROUTES)) {
      await clearRateLimits(app);
      const { status } = await call(route, holder.token);
      if (need === p || need === `lead or ${p}` || need === 'team' || comesWith(need, p))
        expect([401, 403], `${route} with ${p}`).not.toContain(status);
      else expect(status, `${route} with ${p}`).toBe(403);
    }
  });

  it('opens the team routes to someone others report to, and only those', async () => {
    const lead = await c.employee();
    await c.employee({ managerId: lead.id });
    const access = { role: null, employeeId: lead.id, leads: true, grants: [] };
    for (const [route, need] of Object.entries(PEOPLE_ROUTES)) {
      await clearRateLimits(app);
      const { status } = await call(route, lead.token);
      const open = need === 'team' || need.startsWith('lead or ');
      expect(mayPeople(access, route as PeopleRoute), route).toBe(open);
      if (open) expect([401, 403], route).not.toContain(status);
      else expect(status, route).toBe(403);
    }
  });

  it('keeps an employee out of every marketplace route', async () => {
    const open = ['GET /admin/me', 'POST /admin/auth/logout'];
    for (const route of Object.keys(ADMIN_ROUTE_ROLES).filter((r) => !open.includes(r)))
      expect((await call(route, plain.token)).status, route).toBe(403);
    const me = await c
      .http()
      .get('/admin/me')
      .set('Authorization', `Bearer ${plain.token}`)
      .expect(200);
    expect(me.body).toMatchObject({ role: null, grants: [] });
    expect(me.body.employeeId).toBeTruthy();
  });

  it('lets a finance permission open its pages and nothing else', async () => {
    const viewer = await c.employee({
      grants: [{ permission: 'finance.settlements.view', departmentId: null }],
    });
    for (const route of Object.keys(ADMIN_ROUTE_ROLES) as AdminRoute[]) {
      if (route === 'GET /admin/me' || route === 'POST /admin/auth/logout') continue;
      const { status } = await call(route, viewer.token);
      if (PERMISSION_OPENS[route] === 'finance.settlements.view')
        expect([401, 403], route).not.toContain(status);
      else expect(status, route).toBe(403);
    }
  });
});
