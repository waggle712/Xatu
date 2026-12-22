import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  OTP_CODE_TTL_SECONDS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_SECONDS,
  type OtpStartResponse,
  type OtpVerifyResponse,
  PHONE_PROOF_TTL_SECONDS,
} from '@xatu/shared';
import { AnalyticsService } from '../../../analytics/analytics.service.js';
import { AppError } from '../../../common/errors.js';
import { env } from '../../../config/env.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { type OtpLanguage, WhatsAppOtpSender } from './whatsapp-sender.js';

/** Per-phone send limits (the per-IP ones are @RateLimit on the routes). */
const SHORT_WINDOW_SECONDS = 10 * 60;
const SHORT_WINDOW_MAX = 3;
const DAY_SECONDS = 24 * 60 * 60;
const DAY_MAX = 10;
/** Challenges are deleted this long after they were made (daily prune). */
const KEEP_HOURS = 24;

/** Development and tests only; env refuses production without OTP_CODE_SECRET. */
const DEV_OTP_CODE_SECRET = 'development-only-otp-code-secret-never-used-in-production';
const secret = (): string => env.OTP_CODE_SECRET ?? DEV_OTP_CODE_SECRET;

const hmac = (value: string): string => createHmac('sha256', secret()).update(value).digest('hex');
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const codeHash = (challengeId: string, code: string): string => hmac(`${challengeId}:${code}`);

export const otpErrors = {
  unavailable: () =>
    new AppError(
      'otp_unavailable',
      'WhatsApp codes are not available right now. Please get the code by SMS.',
      HttpStatus.SERVICE_UNAVAILABLE,
    ),
  rateLimited: (retryAfterSeconds: number) =>
    new AppError(
      'otp_rate_limited',
      'Please wait a little before asking for another code.',
      HttpStatus.TOO_MANY_REQUESTS,
      { retryAfterSeconds },
    ),
  wrongCode: (attemptsLeft: number) =>
    new AppError('otp_wrong_code', 'That code is not right.', HttpStatus.BAD_REQUEST, {
      attemptsLeft,
    }),
  expired: () =>
    new AppError(
      'otp_expired',
      'This code has expired. Please ask for a new one.',
      HttpStatus.GONE,
    ),
  tooManyAttempts: () =>
    new AppError(
      'otp_too_many_attempts',
      'Too many wrong codes. Please ask for a new one.',
      HttpStatus.TOO_MANY_REQUESTS,
    ),
  invalidProof: () =>
    new AppError(
      'invalid_phone_proof',
      'Your phone check has expired. Please ask for a new code.',
      HttpStatus.UNAUTHORIZED,
    ),
};

type VerifyOutcome =
  | { kind: 'expired' }
  | { kind: 'too_many' }
  | { kind: 'wrong'; attemptsLeft: number }
  | { kind: 'ok'; phoneProof: string };

/**
 * WhatsApp login codes (whatsapp_otp). A challenge holds only the HMAC of its 6-digit code; the
 * right code turns it into a single-use phone proof (only its sha256 is kept) that sign-in and
 * the deletion re-check consume. The flag is checked by the routes, not here.
 * Times are the database clock (timestamptz columns, now()), so every check agrees.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  /** Most WhatsApp codes sent in one IST day, across everyone (WHATSAPP_OTP_DAILY_MAX). */
  dailyMax = env.WHATSAPP_OTP_DAILY_MAX;
  private capLoggedOn: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: WhatsAppOtpSender,
    private readonly analytics: AnalyticsService,
  ) {}

  /** A message can actually go out: a real sender, or the fake outside production. */
  get senderUsable(): boolean {
    return this.sender.real || env.NODE_ENV !== 'production';
  }

  /**
   * Sends a new code. The challenge is saved (under a per-phone lock, so parallel starts can't
   * pass the limits) and committed before the send; a failed send expires it at once.
   */
  async start(phone: string, language: OtpLanguage, ip?: string): Promise<OtpStartResponse> {
    if (!this.senderUsable) throw otpErrors.unavailable();
    const challengeId = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp:${phone}`}))`;
      await this.checkDailyCapTx(tx);
      const retryAfter = await this.retryAfterTx(tx, phone);
      if (retryAfter > 0) throw otpErrors.rateLimited(retryAfter);
      await tx.$executeRaw`
        INSERT INTO otp_challenges (id, phone, code_hash, ip_hash, expires_at, created_at)
        VALUES (${challengeId}::uuid, ${phone}, ${codeHash(challengeId, code)},
                ${ip ? hmac(ip) : null}, now() + make_interval(secs => ${OTP_CODE_TTL_SECONDS}),
                now())`;
    });

    try {
      await this.sender.send(phone, code, language);
    } catch (err) {
      await this.prisma.$executeRaw`
        UPDATE otp_challenges SET expires_at = now() WHERE id = ${challengeId}::uuid`;
      // Sender errors never carry the code or the token.
      this.logger.warn(
        `WhatsApp code not sent (challenge ${challengeId}): ${err instanceof Error ? err.message : 'unknown error'}`,
      );
      throw otpErrors.unavailable();
    }

    // One fixed anonymous id: a per-send id would create a new person on every send.
    this.analytics.capture('otp-anon', 'otp_sent', { channel: 'whatsapp', language });
    return {
      challengeId,
      expiresInSeconds: OTP_CODE_TTL_SECONDS,
      resendInSeconds: OTP_RESEND_SECONDS,
    };
  }

  /**
   * Global cost cap: once dailyMax codes were made since midnight IST, start answers
   * otp_unavailable (the app falls back to SMS). Logged once per day, without any phone.
   */
  private async checkDailyCapTx(tx: Prisma.TransactionClient): Promise<void> {
    const [row] = await tx.$queryRaw<{ n: number; day: string }[]>`
      SELECT count(*)::int AS n, to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day
        FROM otp_challenges
       WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`;
    if (row!.n < this.dailyMax) return;
    if (this.capLoggedOn !== row!.day) {
      this.capLoggedOn = row!.day;
      this.logger.error(
        `WhatsApp daily cap of ${this.dailyMax} codes reached (WHATSAPP_OTP_DAILY_MAX); sending by SMS only until midnight IST`,
      );
    }
    throw otpErrors.unavailable();
  }

  /** Checks a code. The row is locked, so parallel guesses can't go past OTP_MAX_ATTEMPTS. */
  async verify(challengeId: string, code: string): Promise<OtpVerifyResponse> {
    const outcome = await this.prisma.$transaction(async (tx): Promise<VerifyOutcome> => {
      const [row] = await tx.$queryRaw<
        { code_hash: string; attempts: number; verified: boolean; expired: boolean }[]
      >`
        SELECT code_hash, attempts, verified_at IS NOT NULL AS verified, expires_at <= now() AS expired
          FROM otp_challenges WHERE id = ${challengeId}::uuid FOR UPDATE`;
      // An unknown challenge looks the same as an old one; a used code never mints a second proof.
      if (!row || row.verified) return { kind: 'expired' };
      if (row.attempts >= OTP_MAX_ATTEMPTS) return { kind: 'too_many' };
      if (row.expired) return { kind: 'expired' };

      const expected = Buffer.from(row.code_hash, 'hex');
      const given = Buffer.from(codeHash(challengeId, code), 'hex');
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
        const attempts = row.attempts + 1;
        await tx.$executeRaw`
          UPDATE otp_challenges SET attempts = ${attempts} WHERE id = ${challengeId}::uuid`;
        const attemptsLeft = OTP_MAX_ATTEMPTS - attempts;
        return attemptsLeft > 0 ? { kind: 'wrong', attemptsLeft } : { kind: 'too_many' };
      }

      const phoneProof = randomBytes(32).toString('base64url');
      await tx.$executeRaw`
        UPDATE otp_challenges
           SET verified_at = now(),
               proof_hash = ${sha256(phoneProof)},
               proof_expires_at = now() + make_interval(secs => ${PHONE_PROOF_TTL_SECONDS})
         WHERE id = ${challengeId}::uuid`;
      return { kind: 'ok', phoneProof };
    });

    // Thrown after the commit, so a wrong guess still counts.
    switch (outcome.kind) {
      case 'ok':
        return { phoneProof: outcome.phoneProof };
      case 'wrong':
        throw otpErrors.wrongCode(outcome.attemptsLeft);
      case 'too_many':
        throw otpErrors.tooManyAttempts();
      case 'expired':
        throw otpErrors.expired();
    }
  }

  /**
   * Uses up a phone proof inside the caller's transaction (sign-in, deletion re-check). Throws
   * 401 invalid_phone_proof if it is unknown, used or older than PHONE_PROOF_TTL_SECONDS.
   */
  async consumeProofTx(
    tx: Prisma.TransactionClient,
    proof: string,
  ): Promise<{ phone: string; verifiedAt: Date }> {
    const [row] = await tx.$queryRaw<{ phone: string; verified_at: Date }[]>`
      UPDATE otp_challenges SET used_at = now()
       WHERE proof_hash = ${sha256(proof)} AND used_at IS NULL AND proof_expires_at > now()
       RETURNING phone, verified_at`;
    if (!row) throw otpErrors.invalidProof();
    return { phone: row.phone, verifiedAt: row.verified_at };
  }

  /** Deletes challenges made more than 24 hours ago (daily, OtpJobs). Returns how many. */
  async pruneExpired(): Promise<number> {
    return this.prisma.$executeRaw`
      DELETE FROM otp_challenges WHERE created_at < now() - make_interval(hours => ${KEEP_HOURS})`;
  }

  /**
   * Seconds until this phone may get another code (0 = now). Failed sends count too. Limits:
   * a 30 s gap, 3 per 10 minutes, 10 per 24 hours.
   */
  private async retryAfterTx(tx: Prisma.TransactionClient, phone: string): Promise<number> {
    const rows = await tx.$queryRaw<{ age: number }[]>`
      SELECT EXTRACT(EPOCH FROM now() - created_at)::float8 AS age
        FROM otp_challenges
       WHERE phone = ${phone} AND created_at > now() - make_interval(secs => ${DAY_SECONDS})
       ORDER BY created_at DESC
       LIMIT ${DAY_MAX}`;
    // rows[i].age: seconds since the (i+1)-th newest code. A window frees up when the code
    // that filled it gets old enough.
    const waits = [0];
    if (rows[0]) waits.push(OTP_RESEND_SECONDS - rows[0].age);
    const recent = rows.filter((r) => r.age < SHORT_WINDOW_SECONDS);
    if (recent.length >= SHORT_WINDOW_MAX) {
      waits.push(SHORT_WINDOW_SECONDS - recent[SHORT_WINDOW_MAX - 1]!.age);
    }
    if (rows.length >= DAY_MAX) waits.push(DAY_SECONDS - rows[DAY_MAX - 1]!.age);
    const wait = Math.max(...waits);
    return wait > 0 ? Math.ceil(wait) : 0;
  }
}
