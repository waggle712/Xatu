import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ADMIN_ROUTE_ROLES, ADMIN_SIGN_IN_ROUTES, STAFF_ROLES, type StaffRole } from '@xatu/shared';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser, staffSession } from './support/app.js';

/** Express 5 router: every registered "METHOD /path". */
function registeredRoutes(app: INestApplication): string[] {
  const instance = app.getHttpAdapter().getInstance() as {
    router?: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
    _router?: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
  };
  const stack = (instance.router ?? instance._router)!.stack;
  const out: string[] = [];
  for (const layer of stack) {
    if (!layer.route) continue;
    for (const m of Object.keys(layer.route.methods)) {
      out.push(`${m.toUpperCase()} ${layer.route.path}`);
    }
  }
  return out;
}

// Pre-launch test #9 (prompt 20): every staff route is in the role matrix, an app token never
// opens one, and no role outside a route's list gets through.
describe('Admin route inventory and role matrix (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const tokens = new Map<StaffRole, string>();
  let appToken: string;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
    for (const role of STAFF_ROLES) {
      await clearRateLimits(app);
      const u = await signInNewUser(app);
      await prisma.staffMember.create({ data: { userId: u.userId, role } });
      tokens.set(role, await staffSession(app, u.token));
      appToken = u.token;
    }
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const call = (route: string, token: string) => {
    const [method, path] = route.split(' ') as [string, string];
    const url = path.replace(/:[A-Za-z]+/g, () => randomUUID());
    const r = request(app.getHttpServer());
    const req = method === 'GET' ? r.get(url) : r.post(url).send({});
    return req.set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID());
  };

  it('every /admin route is in the matrix, and every matrix entry exists', () => {
    const admin = registeredRoutes(app).filter((r) => r.split(' ')[1]!.startsWith('/admin'));
    const known = new Set([...Object.keys(ADMIN_ROUTE_ROLES), ...ADMIN_SIGN_IN_ROUTES]);
    expect(admin.filter((r) => !known.has(r))).toEqual([]);
    expect([...known].filter((r) => !admin.includes(r))).toEqual([]);
  });

  it.each(Object.entries(ADMIN_ROUTE_ROLES))('%s', async (route, allowed) => {
    // A phone sign-in token alone is never enough.
    await call(route, appToken).expect(401);
    for (const role of STAFF_ROLES) {
      const res = await call(route, tokens.get(role)!);
      if ((allowed as readonly StaffRole[]).includes(role)) {
        expect([401, 403], `${route} as ${role}`).not.toContain(res.status);
      } else {
        expect(res.status, `${route} as ${role}`).toBe(403);
      }
      // Logging out ends the session used for it; sign that role in again.
      if (route === 'POST /admin/auth/logout' && res.status === 204) {
        tokens.set(role, await refreshed(role));
      }
    }
  });

  async function refreshed(role: StaffRole): Promise<string> {
    const s = await prisma.staffMember.findFirstOrThrow({
      where: { role },
      orderBy: { createdAt: 'desc' },
    });
    await prisma.staffMfa.deleteMany({ where: { staffId: s.id } });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: s.userId } });
    const res = await request(app.getHttpServer())
      .post('/auth/session')
      .send({ firebaseIdToken: `ok|${u.firebaseUid}|${u.phone}`, language: 'en' })
      .expect(200);
    return staffSession(app, res.body.accessToken as string);
  }
});
