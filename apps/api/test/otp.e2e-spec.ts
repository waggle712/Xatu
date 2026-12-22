import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppError } from '../src/common/errors.js';
import { FlagsService } from '../src/modules/flags/flags.service.js';
import { OtpService } from '../src/modules/identity/otp/otp.service.js';
import type { FakeOtpSender } from '../src/modules/identity/otp/whatsapp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, type RecordedEvent } from './support/app.js';

// WhatsApp login codes: challenges, limits and the single-use phone proof (Testcontainers).
describe('WhatsApp login codes (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let whatsapp: FakeOtpSender;
  let events: RecordedEvent[];
  const http = () => request(app.getHttpServer());
  const run = Date.now().toString().slice(-6);
  let n = 0;
  // +91, a 7, six digits from the run, then a 3-digit index: a fresh phone for every test.
  const newPhone = () => `+917${run}${String(++n).padStart(3, '0')}`;

  async function setFlag(enabled: boolean): Promise<void> {
    const data = { enabled, rolloutPercent: 100, reason: 'e2e test', updatedById: randomUUID() };
    await prisma.featureFlag.upsert({
      where: { key: 'whatsapp_otp' },
      create: { key: 'whatsapp_otp', ...data },
      update: data,
    });
    app.get(FlagsService).invalidate();
  }

  const start = (phone: string, language?: string) =>
    http().post('/auth/otp/start').send({ phone, language });
  const verify = (challengeId: string, code: string) =>
    http().post('/auth/otp/verify').send({ challengeId, code });
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  /** Moves every challenge of a phone back in time, as if `seconds` had passed. */
  async function age(phone: string, seconds: number): Promise<void> {
    await prisma.$executeRaw`
      UPDATE otp_challenges
         SET created_at = created_at - make_interval(secs => ${seconds}),
             expires_at = expires_at - make_interval(secs => ${seconds})
       WHERE phone = ${phone}`;
  }

  async function started(phone: string): Promise<{ challengeId: string; code: string }> {
    const res = await start(phone).expect(200);
    const code = whatsapp.lastCode(phone);
    expect(code).toMatch(/^\d{6}$/);
    return { challengeId: res.body.challengeId as string, code: code! };
  }

  beforeAll(async () => {
    ({ app, whatsapp, events } = await createTestApp());
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    await setFlag(true);
    whatsapp.down = false;
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({ where: { key: 'whatsapp_otp' } });
    await app.close();
  });

  it('start sends a 6-digit code on WhatsApp and stores only its hash', async () => {
    const phone = newPhone();
    const res = await start(phone).expect(200);
    expect(res.body).toEqual({
      challengeId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expiresInSeconds: 300,
      resendInSeconds: 30,
    });
    const code = whatsapp.lastCode(phone)!;
    expect(code).toMatch(/^\d{6}$/);
    // No language asked for: Tamil, the app's default.
    expect(whatsapp.sent.at(-1)).toEqual({ phone, language: 'ta' });

    const row = await prisma.otpChallenge.findUniqueOrThrow({
      where: { id: res.body.challengeId },
    });
    expect(row.phone).toBe(phone);
    expect(row.channel).toBe('whatsapp');
    expect(row.attempts).toBe(0);
    expect(row.codeHash).not.toBe(code);
    expect(row.codeHash).not.toContain(code);
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(300_000);

    const sent = events.filter((e) => e.event === 'otp_sent').at(-1);
    expect(sent).toEqual({
      distinctId: 'otp-anon',
      event: 'otp_sent',
      properties: { channel: 'whatsapp', language: 'ta' },
    });
    expect(JSON.stringify(sent)).not.toContain(phone.slice(3));
  });

  it('sends in English when asked, and in Tamil for any other language', async () => {
    const en = newPhone();
    await start(en, 'en').expect(200);
    expect(whatsapp.sent.at(-1)).toEqual({ phone: en, language: 'en' });
    const other = newPhone();
    await start(other, 'fr').expect(200);
    expect(whatsapp.sent.at(-1)).toEqual({ phone: other, language: 'ta' });
  });

  it('a wrong code says how many tries are left', async () => {
    const { challengeId, code } = await started(newPhone());
    const res = await verify(challengeId, wrong(code)).expect(400);
    expect(res.body.error.code).toBe('otp_wrong_code');
    expect(res.body.error.details).toEqual({ attemptsLeft: 4 });
  });

  it('the 5th wrong code kills the challenge, so even the right code is then refused', async () => {
    const { challengeId, code } = await started(newPhone());
    for (const left of [4, 3, 2, 1]) {
      const res = await verify(challengeId, wrong(code)).expect(400);
      expect(res.body.error.details).toEqual({ attemptsLeft: left });
    }
    const fifth = await verify(challengeId, wrong(code)).expect(429);
    expect(fifth.body.error.code).toBe('otp_too_many_attempts');
    const right = await verify(challengeId, code).expect(429);
    expect(right.body.error.code).toBe('otp_too_many_attempts');
  });

  it('parallel wrong guesses cannot go past 5 tries', async () => {
    const { challengeId, code } = await started(newPhone());
    const results = await Promise.all(
      Array.from({ length: 8 }, () => verify(challengeId, wrong(code))),
    );
    expect(results.filter((r) => r.status === 400)).toHaveLength(4);
    expect(results.filter((r) => r.status === 429)).toHaveLength(4);
    const row = await prisma.otpChallenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(row.attempts).toBe(5);
  });

  it('the right code returns a phone proof once; the code cannot mint a second one', async () => {
    const { challengeId, code } = await started(newPhone());
    const res = await verify(challengeId, code).expect(200);
    expect(Object.keys(res.body)).toEqual(['phoneProof']);
    const proof = res.body.phoneProof as string;
    expect(proof.length).toBeGreaterThanOrEqual(40);

    const row = await prisma.otpChallenge.findUniqueOrThrow({ where: { id: challengeId } });
    expect(row.verifiedAt).not.toBeNull();
    expect(row.proofHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.proofHash).not.toBe(proof);
    expect(row.proofExpiresAt!.getTime() - row.verifiedAt!.getTime()).toBe(600_000);

    const again = await verify(challengeId, code).expect(410);
    expect(again.body.error.code).toBe('otp_expired');
  });

  it('a code is refused once 300 s have passed', async () => {
    const phone = newPhone();
    const { challengeId, code } = await started(phone);
    await age(phone, 301);
    const res = await verify(challengeId, code).expect(410);
    expect(res.body.error.code).toBe('otp_expired');
  });

  it('an unknown challenge looks expired', async () => {
    const res = await verify(randomUUID(), '123456').expect(410);
    expect(res.body.error.code).toBe('otp_expired');
  });

  it('a new code for the same phone waits 30 s', async () => {
    const phone = newPhone();
    await started(phone);
    const res = await start(phone).expect(429);
    expect(res.body.error.code).toBe('otp_rate_limited');
    const wait = res.body.error.details.retryAfterSeconds as number;
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(30);
  });

  it('allows 3 codes per phone in 10 minutes', async () => {
    const phone = newPhone();
    for (let i = 0; i < 3; i++) {
      await started(phone);
      await age(phone, 31);
    }
    const res = await start(phone).expect(429);
    expect(res.body.error.code).toBe('otp_rate_limited');
    const wait = res.body.error.details.retryAfterSeconds as number;
    expect(wait).toBeGreaterThan(30);
    expect(wait).toBeLessThanOrEqual(600);

    await age(phone, 600);
    await start(phone).expect(200);
  });

  it('allows 10 codes per phone in 24 hours', async () => {
    const phone = newPhone();
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
    await prisma.otpChallenge.createMany({
      data: Array.from({ length: 10 }, (_, i) => ({
        phone,
        codeHash: 'x'.repeat(64),
        createdAt: hoursAgo(i + 1),
        expiresAt: hoursAgo(i + 1),
      })),
    });
    const res = await start(phone).expect(429);
    expect(res.body.error.code).toBe('otp_rate_limited');
    expect(res.body.error.details.retryAfterSeconds).toBeGreaterThan(600);
  });

  it('parallel starts for one phone send exactly one code', async () => {
    const phone = newPhone();
    const results = await Promise.all(Array.from({ length: 5 }, () => start(phone)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 429)).toHaveLength(4);
    expect(await prisma.otpChallenge.count({ where: { phone } })).toBe(1);
  });

  it('refuses a number that is not an Indian mobile', async () => {
    const res = await start('+15551234567').expect(400);
    expect(res.body.error.code).toBe('validation_failed');
    await start('+915123456789').expect(400);
    expect(whatsapp.lastCode('+15551234567')).toBeUndefined();
  });

  it('flag off: methods say no WhatsApp and start sends the app to SMS', async () => {
    expect((await http().get('/auth/methods').expect(200)).body).toEqual({ whatsapp: true });
    await setFlag(false);
    expect((await http().get('/auth/methods').expect(200)).body).toEqual({ whatsapp: false });
    const phone = newPhone();
    const res = await start(phone).expect(503);
    expect(res.body.error.code).toBe('otp_unavailable');
    expect(whatsapp.lastCode(phone)).toBeUndefined();
    expect(await prisma.otpChallenge.count({ where: { phone } })).toBe(0);
  });

  it('a failed WhatsApp send returns otp_unavailable and its code never works', async () => {
    const phone = newPhone();
    whatsapp.down = true;
    const res = await start(phone).expect(503);
    expect(res.body.error.code).toBe('otp_unavailable');
    const row = await prisma.otpChallenge.findFirstOrThrow({ where: { phone } });
    expect(row.expiresAt.getTime()).toBeLessThan(row.createdAt.getTime() + 300_000);
    whatsapp.down = false;
    // The fake remembers the code it failed to deliver; it must still be refused.
    const code = whatsapp.lastCode(phone)!;
    expect(code).toMatch(/^\d{6}$/);
    expect((await verify(row.id, code).expect(410)).body.error.code).toBe('otp_expired');
    expect(events.some((e) => e.event === 'otp_sent' && e.distinctId === row.id)).toBe(false);
  });

  it('consumeProofTx accepts a proof once and only while it is fresh', async () => {
    const otp = app.get(OtpService);
    const consume = (proof: string) => prisma.$transaction((tx) => otp.consumeProofTx(tx, proof));

    const phone = newPhone();
    const { challengeId, code } = await started(phone);
    const proof = (await verify(challengeId, code).expect(200)).body.phoneProof as string;
    const used = await consume(proof);
    expect(used.phone).toBe(phone);
    expect(used.verifiedAt).toBeInstanceOf(Date);
    await expect(consume(proof)).rejects.toMatchObject({ code: 'invalid_phone_proof' });
    await expect(consume('not-a-real-proof-at-all-000000000000000000')).rejects.toBeInstanceOf(
      AppError,
    );

    // A proof older than 600 s is refused.
    await clearRateLimits(app);
    const late = newPhone();
    const second = await started(late);
    const lateProof = (await verify(second.challengeId, second.code).expect(200)).body
      .phoneProof as string;
    await prisma.$executeRaw`
      UPDATE otp_challenges SET proof_expires_at = proof_expires_at - interval '601 seconds'
       WHERE id = ${second.challengeId}::uuid`;
    await expect(consume(lateProof)).rejects.toMatchObject({ code: 'invalid_phone_proof' });
  });

  it('stops sending at the daily cap (503 otp_unavailable, SMS fallback) and logs it once', async () => {
    const otp = app.get(OtpService);
    const original = otp.dailyMax;
    const errorLog = vi.spyOn(otp['logger'], 'error').mockImplementation(() => undefined);
    try {
      const [todayRow] = await prisma.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM otp_challenges
         WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`;
      const today = todayRow!.n;
      otp.dailyMax = today + 1;
      await started(newPhone()); // the last one under the cap
      const phone = newPhone();
      for (let i = 0; i < 2; i++) {
        const res = await start(phone).expect(503);
        expect(res.body.error.code).toBe('otp_unavailable');
      }
      expect(await prisma.otpChallenge.count({ where: { phone } })).toBe(0);
      expect(errorLog).toHaveBeenCalledTimes(1);
      expect(String(errorLog.mock.calls[0]![0])).toContain(String(today + 1));
      expect(String(errorLog.mock.calls[0]![0])).not.toContain(phone);
    } finally {
      otp.dailyMax = original;
      errorLog.mockRestore();
    }
  });

  it('pruneExpired removes challenges older than 24 hours and keeps fresh ones', async () => {
    const oldPhone = newPhone();
    const freshPhone = newPhone();
    const ago = new Date(Date.now() - 25 * 3600_000);
    const old = await prisma.otpChallenge.create({
      data: { phone: oldPhone, codeHash: 'x'.repeat(64), createdAt: ago, expiresAt: ago },
    });
    const { challengeId } = await started(freshPhone);
    const removed = await app.get(OtpService).pruneExpired();
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await prisma.otpChallenge.findUnique({ where: { id: old.id } })).toBeNull();
    expect(await prisma.otpChallenge.findUnique({ where: { id: challengeId } })).not.toBeNull();
  });
});
