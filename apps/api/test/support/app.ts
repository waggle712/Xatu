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
  async send(messages: PushMessage[]): Promise<PushResult[]> {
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
