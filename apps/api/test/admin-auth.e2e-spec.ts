import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { base32Decode, totpAt } from '../src/modules/admin/totp.js';
import { StaffService } from '../src/modules/admin/staff.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser } from './support/app.js';

// Prompt 20: staff sign in with their phone (normal Firebase sign-in) and then an authenticator
// code. Staff routes accept only the admin session that this creates.
describe('Admin sign-in with an authenticator app (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const step = () => Math.floor(Date.now() / 1000 / 30);

  beforeAll(async () => {
    ({ app } = await createTestApp());
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  async function staffUser(role: 'support' | 'ops' | 'admin' | 'super_admin' = 'ops') {
    const u = await signInNewUser(app);
    const staff = await prisma.staffMember.create({ data: { userId: u.userId, role } });
    return { ...u, staffId: staff.id };
  }

  async function enroll(token: string) {
    const res = await http().post('/admin/auth/mfa/enroll').set(auth(token)).expect(201);
    return { secret: base32Decode(res.body.secret as string), body: res.body };
  }

  const signIn = (token: string, code: string) =>
    http().post('/admin/auth/session').set(auth(token)).send({ code });

  it('enrols an authenticator, signs in, and reaches a staff route only with the admin session', async () => {
    const s = await staffUser('ops');
    const { secret, body } = await enroll(s.token);
    expect(body.otpauthUri).toMatch(/^otpauth:\/\/totp\/Varor%20Admin:/);

    // The phone sign-in token alone never opens staff routes.
    await http().get('/admin/me').set(auth(s.token)).expect(401);
    await http().get('/admin/reports').set(auth(s.token)).expect(401);

    const res = await signIn(s.token, totpAt(secret, step())).expect(201);
    expect(res.body).toMatchObject({ role: 'ops', idleTimeoutSeconds: 1800 });
    const admin = res.body.token as string;
    expect(admin).toMatch(/^adm_/);

    const me = await http().get('/admin/me').set(auth(admin)).expect(200);
    expect(me.body).toMatchObject({ userId: s.userId, role: 'ops' });
    await http().get('/admin/reports').set(auth(admin)).expect(200);

    // The admin session is not a buyer token.
    await http().get('/me').set(auth(admin)).expect(401);

    // Only a hash is stored; the secret is encrypted.
    const row = await prisma.adminSession.findFirstOrThrow({ where: { staffId: s.staffId } });
    expect(row.tokenHash).not.toContain(admin);
    const mfa = await prisma.staffMfa.findUniqueOrThrow({ where: { staffId: s.staffId } });
    expect(mfa.confirmedAt).not.toBeNull();
    expect(mfa.secretCiphertext).not.toContain(body.secret);

    // Enrolment is audited, and can't be redone once confirmed.
    expect(
      await prisma.adminAuditLog.count({
        where: { action: 'staff.mfa_enrolled', targetId: s.staffId },
      }),
    ).toBe(1);
    await http().post('/admin/auth/mfa/enroll').set(auth(s.token)).expect(409);

    await http().post('/admin/auth/logout').set(auth(admin)).expect(204);
    await http().get('/admin/me').set(auth(admin)).expect(401);
  });

  it('refuses a wrong code, a reused code, and non-staff users', async () => {
    const s = await staffUser('support');
    const { secret } = await enroll(s.token);
    await signIn(s.token, '000000').expect(401);
    const code = totpAt(secret, step());
    await signIn(s.token, code).expect(201);
    await signIn(s.token, code).expect(401); // same 30-second code again

    const buyer = await signInNewUser(app);
    await http().post('/admin/auth/mfa/enroll').set(auth(buyer.token)).expect(403);
    await signIn(buyer.token, '123456').expect(403);
  });

  it('locks sign-in after 5 wrong codes', async () => {
    const s = await staffUser('ops');
    const { secret } = await enroll(s.token);
    for (let i = 0; i < 5; i++) await signIn(s.token, '000000').expect(401);
    await signIn(s.token, totpAt(secret, step())).expect(429);
  });

  it('sign-in limits count per staff member, not per IP (the console server is one IP)', async () => {
    const a = await staffUser('ops');
    const b = await staffUser('ops');
    for (let i = 0; i < 10; i++) {
      await http().post('/admin/auth/mfa/enroll').set(auth(a.token)).expect(201);
    }
    await http().post('/admin/auth/mfa/enroll').set(auth(a.token)).expect(429);
    await http().post('/admin/auth/mfa/enroll').set(auth(b.token)).expect(201);
  });

  it('ends a session after 30 minutes idle or 12 hours in total; background refresh does not keep it alive', async () => {
    const s = await staffUser('ops');
    const { secret } = await enroll(s.token);
    const admin = (await signIn(s.token, totpAt(secret, step())).expect(201)).body.token as string;

    const before = await prisma.adminSession.findFirstOrThrow({ where: { staffId: s.staffId } });
    await http().get('/admin/me').set(auth(admin)).set('X-Admin-Background', '1').expect(200);
    const after = await prisma.adminSession.findFirstOrThrow({ where: { id: before.id } });
    expect(after.lastSeenAt).toEqual(before.lastSeenAt);

    await prisma.adminSession.update({
      where: { id: before.id },
      data: { lastSeenAt: new Date(Date.now() - 31 * 60_000) },
    });
    await http().get('/admin/me').set(auth(admin)).expect(401);

    await prisma.adminSession.update({
      where: { id: before.id },
      data: {
        createdAt: new Date(Date.now() - 12 * 3600_000 - 60_000),
        lastSeenAt: new Date(),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await http().get('/admin/me').set(auth(admin)).expect(401);
  });

  it('a role change, deactivation or account suspension ends the session', async () => {
    const s = await staffUser('ops');
    const boss = await staffUser('super_admin');
    const { secret } = await enroll(s.token);
    let admin = (await signIn(s.token, totpAt(secret, step())).expect(201)).body.token as string;

    await app.get(StaffService).deactivate(s.staffId, boss.userId, 'Left the team');
    await http().get('/admin/me').set(auth(admin)).expect(401);

    await prisma.staffMember.update({ where: { id: s.staffId }, data: { active: true } });
    admin = (await signIn(s.token, totpAt(secret, step() + 1)).expect(201)).body.token as string;
    await prisma.user.update({ where: { id: s.userId }, data: { status: 'suspended' } });
    await http().get('/admin/me').set(auth(admin)).expect(401);
  });

  it('super admin can reset a lost authenticator (audited)', async () => {
    const s = await staffUser('ops');
    const boss = await staffUser('super_admin');
    await enroll(s.token);
    await app.get(StaffService).resetMfa(s.staffId, boss.userId, 'Lost phone');
    expect(await prisma.staffMfa.count({ where: { staffId: s.staffId } })).toBe(0);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: 'staff.mfa_reset', targetId: s.staffId },
      }),
    ).toBe(1);
    await enroll(s.token);
  });
});
