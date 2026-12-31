import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ANALYTICS_CLIENT, type AnalyticsClient } from '../src/analytics/analytics.service.js';
import { RATE_LIMIT_KEY_PREFIX } from '../src/common/rate-limit.js';
import { env } from '../src/config/env.js';
import {
  FirebaseVerifier,
  InvalidFirebaseTokenError,
  type VerifiedPhoneIdentity,
} from '../src/modules/identity/firebase-verifier.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ageOtp, phoneProofFor } from './support/app.js';

/** Accepts tokens shaped "ok|<uid>|<phone>"; anything else is invalid. */
class FakeFirebaseVerifier extends FirebaseVerifier {
  async verify(idToken: string): Promise<VerifiedPhoneIdentity> {
    const [kind, uid, phone] = idToken.split('|');
    if (kind !== 'ok' || !uid || !phone) throw new InvalidFirebaseTokenError('bad token');
    return { firebaseUid: uid, phone, authTime: new Date() };
  }

  async deleteUser(): Promise<void> {}
}

// Runs against Testcontainers (see test/global-setup.ts).
describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const redis = new Redis(env.REDIS_URL);
  const run = Date.now().toString().slice(-6);
  // +91 and 10 digits: 7, six from the run, then a 3-digit index (unique per test).
  const phone = (n: number) => `+917${run}${String(n).padStart(3, '0')}`;
  const uid = (n: number) => `test-${run}-${n}`;
  const token = (n: number) => `ok|${uid(n)}|${phone(n)}`;

  const clearRateLimits = async () => {
    const keys = await redis.keys(`${RATE_LIMIT_KEY_PREFIX}*`);
    if (keys.length) await redis.del(...keys);
  };

  const analyticsEvents: {
    distinctId: string;
    event: string;
    properties: Record<string, unknown>;
  }[] = [];
  const recordingAnalytics: AnalyticsClient = {
    capture: (input) => void analyticsEvents.push(input),
    shutdown: async () => undefined,
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FirebaseVerifier)
      .useClass(FakeFirebaseVerifier)
      .overrideProvider(ANALYTICS_CLIENT)
      .useValue(recordingAnalytics)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(clearRateLimits);

  afterAll(async () => {
    // WhatsApp sign-ups have no Firebase id, so this run's phones are matched too.
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { firebaseUid: { startsWith: `test-${run}` } },
          { phone: { startsWith: `+917${run}` } },
        ],
      },
    });
    await prisma.featureFlag.deleteMany({ where: { key: 'whatsapp_otp' } });
    const ids = users.map((u) => u.id);
    await prisma.outboxEvent.deleteMany({ where: { aggregateId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await clearRateLimits();
    await redis.quit();
    await app.close();
  });

  const signIn = (n: number) =>
    request(app.getHttpServer())
      .post('/auth/session')
      .send({ firebaseIdToken: token(n), language: 'en' });

  it('creates a new user on first sign-in and returns tokens', async () => {
    const res = await signIn(1).expect(200);
    expect(res.body.isNewUser).toBe(true);
    expect(res.body.user).toMatchObject({
      phone: phone(1),
      language: 'en',
      roles: ['buyer'],
      isSeller: false,
    });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));

    const outbox = await prisma.outboxEvent.count({
      where: { topic: 'identity.user_signed_up', aggregateId: res.body.user.id },
    });
    expect(outbox).toBe(1);
  });

  it('sends buyer_signed_up once, keyed by user id, with no phone number', async () => {
    const first = await signIn(10).expect(200);
    await signIn(10).expect(200);
    const mine = analyticsEvents.filter((e) => e.distinctId === first.body.user.id);
    expect(mine).toEqual([
      {
        distinctId: first.body.user.id,
        event: 'buyer_signed_up',
        properties: { language: 'en', method: 'sms' },
      },
    ]);
    expect(JSON.stringify(mine)).not.toContain(phone(10).slice(3));
  });

  it('returns the same user on the next sign-in', async () => {
    const first = await signIn(2).expect(200);
    const second = await signIn(2).expect(200);
    expect(second.body.isNewUser).toBe(false);
    expect(second.body.user.id).toBe(first.body.user.id);
    expect(await prisma.user.count({ where: { phone: phone(2) } })).toBe(1);
  });

  it('stores refresh tokens hashed, never in plain text', async () => {
    const res = await signIn(3).expect(200);
    const sessions = await prisma.session.findMany({ where: { userId: res.body.user.id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.refreshTokenHash).not.toBe(res.body.refreshToken);
  });

  it('rejects an invalid Firebase token', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/session')
      .send({ firebaseIdToken: 'forged' })
      .expect(401);
    expect(res.body.error.code).toBe('invalid_firebase_token');
  });

  it('rejects a malformed body with the validation error format', async () => {
    const res = await request(app.getHttpServer()).post('/auth/session').send({}).expect(400);
    expect(res.body.error.code).toBe('validation_failed');
    expect(res.body.error.details[0].path).toBe('firebaseIdToken');
  });

  it('GET /me needs a valid access token', async () => {
    await request(app.getHttpServer()).get('/me').expect(401);
    await request(app.getHttpServer()).get('/me').set('Authorization', 'Bearer nope').expect(401);

    const session = await signIn(4).expect(200);
    const me = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${session.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ id: session.body.user.id, phone: phone(4) });
  });

  describe('PATCH /me', () => {
    const patch = (accessToken: string, body: object) =>
      request(app.getHttpServer())
        .patch('/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send(body);

    it('changes my name and language, and keeps what was not sent', async () => {
      const session = await signIn(40).expect(200);
      const token40 = session.body.accessToken as string;

      const named = await patch(token40, { name: '  Meena R  ' }).expect(200);
      expect(named.body).toMatchObject({
        id: session.body.user.id,
        name: 'Meena R',
        language: 'en',
        phone: phone(40),
      });

      const tamil = await patch(token40, { language: 'ta' }).expect(200);
      expect(tamil.body).toMatchObject({ name: 'Meena R', language: 'ta' });

      const me = await request(app.getHttpServer())
        .get('/me')
        .set('Authorization', `Bearer ${token40}`)
        .expect(200);
      expect(me.body).toEqual(tamil.body);
    });

    it('keeps a space after an initial, so a name never reads as a web address', async () => {
      const session = await signIn(45).expect(200);
      const res = await patch(session.body.accessToken, { name: 'S.Meena' }).expect(200);
      expect(res.body.name).toBe('S. Meena');
    });

    it('refuses an empty change, a bad name and an unknown language', async () => {
      const session = await signIn(41).expect(200);
      for (const body of [
        {},
        { name: ' M ' },
        { name: 'x'.repeat(61) },
        { name: 'Meena \u202Eevil' },
        { name: 'Meena 98765 43210' },
        { name: 'meenaclay.com' },
        { name: 't.me' },
        { language: 'fr' },
      ]) {
        const res = await patch(session.body.accessToken, body).expect(400);
        expect(res.body.error.code).toBe('validation_failed');
      }
    });

    it('never changes anything else, and only for the signed-in person', async () => {
      await request(app.getHttpServer()).patch('/me').send({ name: 'Nobody' }).expect(401);
      const other = await signIn(42).expect(200);
      const session = await signIn(43).expect(200);
      const res = await patch(session.body.accessToken, {
        name: 'Kavi',
        id: other.body.user.id,
        roles: ['admin'],
        phone: phone(44),
        consentRequired: true,
      }).expect(200);
      expect(res.body).toMatchObject({
        id: session.body.user.id,
        roles: ['buyer'],
        phone: phone(43),
        consentRequired: session.body.user.consentRequired,
      });
      const untouched = await prisma.user.findUniqueOrThrow({ where: { id: other.body.user.id } });
      expect(untouched.name).toBeNull();
    });
  });

  it('blocks suspended users even with a valid access token', async () => {
    const session = await signIn(5).expect(200);
    await prisma.user.update({
      where: { id: session.body.user.id },
      data: { status: 'suspended' },
    });
    const res = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${session.body.accessToken}`)
      .expect(403);
    expect(res.body.error.code).toBe('account_suspended');
    await signIn(5).expect(403);
  });

  describe('renewing a login', () => {
    const PHONE = 'f3b1c1de-6c1a-4f0e-9d57-0d7a3a0b1c2d';
    /** The app sends a secret of its own with each renewal; apps from before it send none. */
    const refresh = (refreshToken: string, loginKey: string | null = PHONE) => {
      const req = request(app.getHttpServer()).post('/auth/refresh');
      if (loginKey) req.set('X-Login-Key', loginKey);
      return req.send({ refreshToken });
    };
    const logout = (refreshToken: string) =>
      request(app.getHttpServer()).post('/auth/logout').send({ refreshToken }).expect(204);
    const activeSessions = (userId: string) =>
      prisma.session.count({ where: { userId, revokedAt: null } });
    /** The renewal of this token happened that long ago. */
    const age = (refreshToken: string, ms: number) =>
      prisma.session.update({
        where: { refreshTokenHash: createHash('sha256').update(refreshToken).digest('hex') },
        data: { revokedAt: new Date(Date.now() - ms) },
      });
    /** One phone signed in, and nothing left from the test before. */
    async function signedIn(n: number) {
      await prisma.session.deleteMany({ where: { user: { phone: phone(n) } } });
      const res = await signIn(n).expect(200);
      return { first: res.body.refreshToken as string, userId: res.body.user.id as string };
    }

    it('gives a new token each time', async () => {
      const { first, userId } = await signedIn(6);
      const second = await refresh(first).expect(200);
      expect(second.body.refreshToken).not.toBe(first);
      await refresh(second.body.refreshToken).expect(200);
      expect(await activeSessions(userId)).toBe(1);
    });

    it('answers again when the first answer was lost on the way to the phone', async () => {
      const { first, userId } = await signedIn(6);
      const other = await signIn(6).expect(200);
      const lost = await refresh(first).expect(200);

      const again = await refresh(first).expect(200);
      expect(again.body.refreshToken).not.toBe(lost.body.refreshToken);
      // This phone and the other one: the lost login does not stay open.
      expect(await activeSessions(userId)).toBe(2);
      // A second lost answer is no different.
      const third = await refresh(first).expect(200);
      await refresh(third.body.refreshToken).expect(200);
      await refresh(other.body.refreshToken).expect(200);
    });

    it('answers both of two renewals sent at the same moment', async () => {
      const { first, userId } = await signedIn(6);
      const both = await Promise.all([refresh(first), refresh(first)]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      expect(await activeSessions(userId)).toBe(1);
    });

    /** Whoever holds the old token is not this phone waiting for its answer: everyone is out. */
    const expectTheft = async (userId: string, stolen: string, loginKey?: string | null) => {
      const res = await refresh(stolen, loginKey).expect(401);
      expect(res.body.error.code).toBe('invalid_refresh_token');
      expect(await activeSessions(userId)).toBe(0);
    };

    it('signs out everywhere when an old token comes back after its new one was used', async () => {
      const { first, userId } = await signedIn(6);
      const second = await refresh(first).expect(200);
      await refresh(second.body.refreshToken).expect(200);
      await expectTheft(userId, first);
    });

    it('signs out everywhere when an old token comes back too late', async () => {
      const { first, userId } = await signedIn(6);
      await refresh(first).expect(200);
      await age(first, 11 * 60_000);
      await expectTheft(userId, first);
    });

    it('signs out everywhere when an old token comes back from another phone', async () => {
      for (const thief of ['00000000-0000-4000-8000-000000000000', null]) {
        const { first, userId } = await signedIn(6);
        await refresh(first).expect(200);
        await expectTheft(userId, first, thief);
      }
    });

    it('signs out everywhere when the first renewal carried no secret to compare', async () => {
      const { first, userId } = await signedIn(6);
      await refresh(first, null).expect(200);
      await expectTheft(userId, first, null);
      const again = await signedIn(6);
      await refresh(again.first, null).expect(200);
      await expectTheft(again.userId, again.first);
    });

    it('never stores the secret as it is', async () => {
      const { first, userId } = await signedIn(6);
      await refresh(first).expect(200);
      const rows = await prisma.session.findMany({ where: { userId } });
      expect(JSON.stringify(rows)).not.toContain(PHONE);
    });

    it('finds a thief who was quick enough to be answered', async () => {
      const { first, userId } = await signedIn(6);
      const owner = await refresh(first).expect(200);
      const thief = await refresh(first).expect(200);
      // The owner did get the first answer, and renews with it: two people hold this login.
      await expectTheft(userId, owner.body.refreshToken);
      await refresh(thief.body.refreshToken).expect(401);
    });

    it('never renews a login the person signed out of', async () => {
      const { first, userId } = await signedIn(6);
      const second = await refresh(first).expect(200);
      await logout(second.body.refreshToken);
      await expectTheft(userId, first);
    });

    it('signs out for good when the phone never got its newest token', async () => {
      const { first, userId } = await signedIn(6);
      await refresh(first).expect(200);
      await logout(first);
      expect(await activeSessions(userId)).toBe(0);
      await expectTheft(userId, first);
    });
  });

  it('logout revokes the session and is idempotent', async () => {
    const session = await signIn(7).expect(200);
    const body = { refreshToken: session.body.refreshToken };
    await request(app.getHttpServer()).post('/auth/logout').send(body).expect(204);
    await request(app.getHttpServer()).post('/auth/logout').send(body).expect(204);
    await request(app.getHttpServer()).post('/auth/refresh').send(body).expect(401);
  });

  it.runIf(env.AUTH_DEV_BYPASS)(
    'never links a real Firebase account by phone while the development login is on',
    async () => {
      await prisma.user.create({ data: { firebaseUid: `test-${run}-real`, phone: phone(9) } });
      const res = await signIn(9).expect(401);
      expect(res.body.error.code).toBe('invalid_firebase_token');
      const user = await prisma.user.findUniqueOrThrow({ where: { phone: phone(9) } });
      expect(user.firebaseUid).toBe(`test-${run}-real`);
    },
  );

  // ── WhatsApp phone proof (POST /auth/otp/verify) instead of a Firebase token ──

  const withProof = (phoneProof: string) =>
    request(app.getHttpServer()).post('/auth/session').send({ phoneProof, language: 'en' });

  it('a phone proof for a new phone signs up a user with no Firebase id', async () => {
    const proof = await phoneProofFor(app, phone(20));
    const res = await withProof(proof).expect(200);
    expect(res.body).toMatchObject({
      isNewUser: true,
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      user: { phone: phone(20), language: 'en', roles: ['buyer'] },
    });
    const [row] = await prisma.$queryRaw<{ firebase_uid: string | null }[]>`
      SELECT firebase_uid FROM users WHERE id = ${res.body.user.id}::uuid`;
    expect(row).toEqual({ firebase_uid: null });
    await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(analyticsEvents.filter((e) => e.distinctId === res.body.user.id)).toEqual([
      {
        distinctId: res.body.user.id,
        event: 'buyer_signed_up',
        properties: { language: 'en', method: 'whatsapp' },
      },
    ]);

    // The proof is single use.
    const again = await withProof(proof).expect(401);
    expect(again.body.error.code).toBe('invalid_phone_proof');
  });

  it('two sign-ins racing with one proof: exactly one gets a session', async () => {
    const proof = await phoneProofFor(app, phone(21));
    const results = await Promise.all([withProof(proof), withProof(proof)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(results.find((r) => r.status === 401)!.body.error.code).toBe('invalid_phone_proof');
    expect(await prisma.user.count({ where: { phone: phone(21) } })).toBe(1);
  });

  it('a phone proof for an existing Firebase user signs that same user in', async () => {
    const first = await signIn(22).expect(200);
    const users = await prisma.user.count();
    const res = await withProof(await phoneProofFor(app, phone(22))).expect(200);
    expect(res.body.isNewUser).toBe(false);
    expect(res.body.user.id).toBe(first.body.user.id);
    expect(await prisma.user.count()).toBe(users);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: first.body.user.id } });
    expect(user.firebaseUid).toBe(uid(22));
  });

  it('a WhatsApp user who later signs in by Firebase SMS stays the same user, now linked', async () => {
    const created = await withProof(await phoneProofFor(app, phone(23))).expect(200);
    // The production path (the development login may not link; see the next test).
    const bypass = env.AUTH_DEV_BYPASS;
    Object.assign(env, { AUTH_DEV_BYPASS: false });
    try {
      const res = await signIn(23).expect(200);
      expect(res.body.isNewUser).toBe(false);
      expect(res.body.user.id).toBe(created.body.user.id);
    } finally {
      Object.assign(env, { AUTH_DEV_BYPASS: bypass });
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { id: created.body.user.id } });
    expect(user.firebaseUid).toBe(uid(23));
    expect(await prisma.user.count({ where: { phone: phone(23) } })).toBe(1);
  });

  it.runIf(env.AUTH_DEV_BYPASS)(
    'the development login never takes over a WhatsApp-only account',
    async () => {
      const created = await withProof(await phoneProofFor(app, phone(24))).expect(200);
      const res = await signIn(24).expect(401);
      expect(res.body.error.code).toBe('invalid_firebase_token');
      const user = await prisma.user.findUniqueOrThrow({ where: { id: created.body.user.id } });
      expect(user.firebaseUid).toBeNull();
    },
  );

  it('a proof older than 10 minutes is refused', async () => {
    const proof = await phoneProofFor(app, phone(25));
    await ageOtp(app, phone(25), 601);
    const res = await withProof(proof).expect(401);
    expect(res.body.error.code).toBe('invalid_phone_proof');
    expect(await prisma.user.count({ where: { phone: phone(25) } })).toBe(0);
  });

  it('a session takes exactly one of a Firebase token and a phone proof', async () => {
    const proof = await phoneProofFor(app, phone(26));
    const both = await request(app.getHttpServer())
      .post('/auth/session')
      .send({ firebaseIdToken: token(26), phoneProof: proof })
      .expect(400);
    expect(both.body.error.code).toBe('validation_failed');
    await request(app.getHttpServer()).post('/auth/session').send({ language: 'en' }).expect(400);
    // The refused request did not spend the proof.
    await withProof(proof).expect(200);
  });

  it('rate-limits sign-in attempts per IP', async () => {
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer())
        .post('/auth/session')
        .send({ firebaseIdToken: 'forged' })
        .expect(401);
    }
    const res = await request(app.getHttpServer())
      .post('/auth/session')
      .send({ firebaseIdToken: token(8) })
      .expect(429);
    expect(res.body.error.code).toBe('rate_limited');
    expect(res.headers['retry-after']).toBe('60');
  });
});
