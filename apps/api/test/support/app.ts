import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import { LEGAL_VERSIONS } from '@xatu/shared';
import request from 'supertest';
import { ANALYTICS_CLIENT, type AnalyticsClient } from '../../src/analytics/analytics.service.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { RATE_LIMIT_KEY_PREFIX } from '../../src/common/rate-limit.js';
import { REDIS } from '../../src/redis/redis.module.js';
import { FlagsService } from '../../src/modules/flags/flags.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { RAZORPAY_CLIENT } from '../../src/modules/payments/razorpay.client.js';
import { FakeRazorpay } from './razorpay.js';
import {
  PUSH_PROVIDER,
  type PushMessage,
  type PushProvider,
  type PushResult,
  SMS_PROVIDER,
  type SmsProvider,
} from '../../src/modules/notifications/providers.js';
import {
  FirebaseVerifier,
  InvalidFirebaseTokenError,
  type VerifiedPhoneIdentity,
} from '../../src/modules/identity/firebase-verifier.js';
import {
  FakeOtpSender,
  WhatsAppOtpSender,
} from '../../src/modules/identity/otp/whatsapp-sender.js';

/** Accepts tokens shaped "ok|<uid>|<phone>" (add "|stale" for a sign-in an hour old). */
export class FakeFirebaseVerifier extends FirebaseVerifier {
  /** Firebase users deleted by account deletion. */
  static readonly deleted: string[] = [];

  async verify(idToken: string): Promise<VerifiedPhoneIdentity> {
    const [kind, uid, phone, age] = idToken.split('|');
    if (kind !== 'ok' || !uid || !phone) throw new InvalidFirebaseTokenError('bad token');
    const authTime = new Date(Date.now() - (age === 'stale' ? 3600_000 : 5_000));
    return { firebaseUid: uid, phone, authTime };
  }

  async deleteUser(firebaseUid: string): Promise<void> {
    FakeFirebaseVerifier.deleted.push(firebaseUid);
  }
}

/** Records pushes; `down` makes every call fail (outage); `dead` tokens report DeviceNotRegistered. */
export class FakePush implements PushProvider {
  sent: PushMessage[] = [];
  down = false;
  dead = new Set<string>();
  /** When set, every send waits for it (to test what happens while a push is in flight). */
  gate: Promise<void> | null = null;
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    if (this.gate) await this.gate;
    if (this.down) throw new Error('push provider down');
    return messages.map((m) => {
      if (this.dead.has(m.to)) return { ok: false, error: 'DeviceNotRegistered', deadToken: true };
      this.sent.push(m);
      return { ok: true };
    });
  }
}

export class FakeSms implements SmsProvider {
  sent: { phone: string; text: string }[] = [];
  down = false;
  async send(phone: string, text: string): Promise<void> {
    if (this.down) throw new Error('sms provider down');
    this.sent.push({ phone, text });
  }
}

export interface RecordedEvent {
  distinctId: string;
  event: string;
  properties: Record<string, unknown>;
}

/** Boots the real app against the Testcontainers database, with Firebase and analytics faked. */
export async function createTestApp(): Promise<{
  app: INestApplication;
  events: RecordedEvent[];
  razorpay: FakeRazorpay;
  push: FakePush;
  sms: FakeSms;
  /** The WhatsApp code sender: `lastCode(phone)` reads the code, `down` makes sends fail. */
  whatsapp: FakeOtpSender;
}> {
  const razorpay = new FakeRazorpay();
  const whatsapp = new FakeOtpSender();
  const push = new FakePush();
  const sms = new FakeSms();
  const events: RecordedEvent[] = [];
  const analytics: AnalyticsClient = {
    capture: (e) => void events.push(e),
    shutdown: async () => undefined,
  };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(FirebaseVerifier)
    .useClass(FakeFirebaseVerifier)
    .overrideProvider(ANALYTICS_CLIENT)
    .useValue(analytics)
    .overrideProvider(RAZORPAY_CLIENT)
    .useValue(razorpay)
    .overrideProvider(PUSH_PROVIDER)
    .useValue(push)
    .overrideProvider(SMS_PROVIDER)
    .useValue(sms)
    .overrideProvider(WhatsAppOtpSender)
    .useValue(whatsapp)
    .compile();
  const app = moduleRef.createNestApplication({ rawBody: true });
  configureApp(app);
  await app.init();
  return { app, events, razorpay, push, sms, whatsapp };
}

/** Clears rate-limit counters, since every test request comes from the same IP. */
export async function clearRateLimits(app: INestApplication): Promise<void> {
  const redis = app.get<Redis>(REDIS);
  const keys = await redis.keys(`${RATE_LIMIT_KEY_PREFIX}*`);
  if (keys.length) await redis.del(...keys);
}

let counter = 0;

/** Signs a brand-new user in and returns their access token and id. */
export async function signInNewUser(app: INestApplication): Promise<{
  token: string;
  userId: string;
  refreshToken: string;
  idToken: string;
  phone: string;
}> {
  counter += 1;
  const n = `${Date.now() % 1_000_000}`.padStart(6, '0') + String(counter % 1000).padStart(3, '0');
  const idToken = `ok|test-user-${n}|+917${n}`;
  const res = await request(app.getHttpServer())
    .post('/auth/session')
    // Accepts the current terms and privacy policy in the same step, as the app does.
    .send({
      firebaseIdToken: idToken,
      language: 'en',
      consents: [
        { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
        { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
      ],
    })
    .expect(200);
  return {
    token: res.body.accessToken as string,
    userId: res.body.user.id as string,
    refreshToken: res.body.refreshToken as string,
    idToken,
    phone: `+917${n}`,
  };
}

/**
 * Makes a signed-in user a staff member with a console session (authenticator enrolled and a
 * code entered), the only credential staff routes accept. Returns the admin session token.
 */
export async function staffSession(app: INestApplication, userToken: string): Promise<string> {
  const { base32Decode, totpAt } = await import('../../src/modules/admin/totp.js');
  const http = () => request(app.getHttpServer());
  const auth = { Authorization: `Bearer ${userToken}` };
  const enrol = await http().post('/admin/auth/mfa/enroll').set(auth).expect(201);
  const code = totpAt(
    base32Decode(enrol.body.secret as string),
    Math.floor(Date.now() / 1000 / 30),
  );
  const res = await http().post('/admin/auth/session').set(auth).send({ code }).expect(201);
  return res.body.token as string;
}

/** Turns the whatsapp_otp flag on or off (the delete in afterAll puts it back to its default). */
export async function setWhatsAppOtp(app: INestApplication, enabled: boolean): Promise<void> {
  const data = { enabled, rolloutPercent: 100, reason: 'e2e test', updatedById: randomUUID() };
  await app.get(PrismaService).featureFlag.upsert({
    where: { key: 'whatsapp_otp' },
    create: { key: 'whatsapp_otp', ...data },
    update: data,
  });
  app.get(FlagsService).invalidate();
}

/**
 * A fresh single-use phone proof for this phone, through the real routes: the flag is turned
 * on, a code is sent with the fake WhatsApp sender, and the code is entered.
 */
export async function phoneProofFor(app: INestApplication, phone: string): Promise<string> {
  const sender = app.get(WhatsAppOtpSender);
  if (!(sender instanceof FakeOtpSender)) throw new Error('phoneProofFor needs the fake sender');
  await setWhatsAppOtp(app, true);
  const http = () => request(app.getHttpServer());
  const started = await http().post('/auth/otp/start').send({ phone }).expect(200);
  const code = sender.lastCode(phone);
  if (!code) throw new Error('no WhatsApp code was sent');
  const verified = await http()
    .post('/auth/otp/verify')
    .send({ challengeId: started.body.challengeId, code })
    .expect(200);
  return verified.body.phoneProof as string;
}

/** Moves a phone's codes and proofs back in time, as if `seconds` had passed. */
export async function ageOtp(app: INestApplication, phone: string, seconds: number): Promise<void> {
  await app.get(PrismaService).$executeRaw`
    UPDATE otp_challenges
       SET created_at = created_at - make_interval(secs => ${seconds}),
           expires_at = expires_at - make_interval(secs => ${seconds}),
           verified_at = verified_at - make_interval(secs => ${seconds}),
           proof_expires_at = proof_expires_at - make_interval(secs => ${seconds})
     WHERE phone = ${phone}`;
}
