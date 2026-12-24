import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { StaffRole } from '@xatu/shared';
import type { Redis } from 'ioredis';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { AppError } from '../../common/errors.js';
import { RATE_LIMIT_KEY_PREFIX } from '../../common/rate-limit.js';
import { env } from '../../config/env.js';
import type { AuthUser } from '../identity/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { REDIS } from '../../redis/redis.module.js';
import { forbidden, StaffService } from './staff.service.js';
import { newTotpSecret, otpauthUri, base32Encode, verifyTotp } from './totp.js';

export const ADMIN_IDLE_SECONDS = 30 * 60;
export const ADMIN_MAX_SECONDS = 12 * 60 * 60;
const ADMIN_TOKEN_PREFIX = 'adm_';
const ISSUER = 'Varor Admin';
const MAX_FAILED_CODES = 5;
const FAILED_WINDOW_SECONDS = 15 * 60;

const mfaKey: Buffer = env.STAFF_MFA_KEY
  ? Buffer.from(env.STAFF_MFA_KEY, 'base64')
  : createHmac('sha256', env.JWT_SECRET).update('staff-mfa-key').digest();

/** AES-256-GCM: iv.tag.ciphertext, base64url. */
export function encryptSecret(secret: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', mfaKey, iv);
  const enc = Buffer.concat([c.update(secret), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64url')).join('.');
}

export function decryptSecret(stored: string): Buffer {
  const [iv, tag, enc] = stored.split('.').map((p) => Buffer.from(p, 'base64url'));
  const d = createDecipheriv('aes-256-gcm', mfaKey, iv!);
  d.setAuthTag(tag!);
  return Buffer.concat([d.update(enc!), d.final()]);
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export interface AdminPrincipal {
  user: AuthUser;
  /** `role` is null for an employee without marketplace access. */
  staff: { userId: string; staffId: string; role: StaffRole | null };
  sessionId: string;
}

function signedOut(): AppError {
  return new AppError(
    'admin_session_expired',
    'Please sign in to the console again.',
    HttpStatus.UNAUTHORIZED,
  );
}

/**
 * Second sign-in step for staff (CLAUDE.md: admin login needs TOTP). The first step is the
 * normal phone sign-in; this turns it plus an authenticator code into an admin session, which
 * is the only credential staff routes accept.
 */
@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  private async activeStaff(userId: string) {
    const s = await this.prisma.staffMember.findUnique({
      where: { userId },
      include: { mfa: true, user: { select: { phone: true } } },
    });
    if (!s?.active) throw forbidden();
    return s;
  }

  /** Starts (or restarts, until confirmed) authenticator enrolment. */
  async enroll(userId: string) {
    const s = await this.activeStaff(userId);
    if (s.mfa?.confirmedAt) {
      throw new AppError(
        'mfa_already_enrolled',
        'An authenticator is already set up. Ask a super admin to reset it.',
        HttpStatus.CONFLICT,
      );
    }
    const secret = newTotpSecret();
    const secretCiphertext = encryptSecret(secret);
    await this.prisma.staffMfa.upsert({
      where: { staffId: s.id },
      create: { staffId: s.id, secretCiphertext },
      update: { secretCiphertext, lastStep: null },
    });
    return { secret: base32Encode(secret), otpauthUri: otpauthUri(secret, ISSUER, s.user.phone) };
  }

  /** Checks the authenticator code and opens an admin session. */
  async createSession(userId: string, code: string) {
    const s = await this.activeStaff(userId);
    if (!s.mfa) {
      throw new AppError(
        'mfa_not_enrolled',
        'Set up your authenticator app first.',
        HttpStatus.CONFLICT,
      );
    }
    const failKey = `${RATE_LIMIT_KEY_PREFIX}admin-mfa-fail:${s.id}`;
    const fails = Number((await this.redis.get(failKey)) ?? 0);
    if (fails >= MAX_FAILED_CODES) {
      throw new AppError(
        'too_many_attempts',
        'Too many wrong codes. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const lastStep = s.mfa.lastStep === null ? null : Number(s.mfa.lastStep);
    const step = verifyTotp(decryptSecret(s.mfa.secretCiphertext), code, Date.now(), lastStep);
    if (step === null) {
      await this.redis.multi().incr(failKey).expire(failKey, FAILED_WINDOW_SECONDS).exec();
      throw new AppError(
        'invalid_code',
        "That code didn't work. Check the app and try again.",
        HttpStatus.UNAUTHORIZED,
      );
    }

    const token = ADMIN_TOKEN_PREFIX + randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ADMIN_MAX_SECONDS * 1000);
    await this.prisma.$transaction(async (tx) => {
      // Compare-and-set on lastStep: two requests with the same code can't both win.
      const { count } = await tx.staffMfa.updateMany({
        where: {
          id: s.mfa!.id,
          OR: [{ lastStep: null }, { lastStep: { lt: BigInt(step) } }],
        },
        data: { lastStep: BigInt(step), confirmedAt: s.mfa!.confirmedAt ?? now },
      });
      if (count !== 1) {
        throw new AppError(
          'invalid_code',
          "That code didn't work. Check the app and try again.",
          HttpStatus.UNAUTHORIZED,
        );
      }
      if (!s.mfa!.confirmedAt) {
        await this.staff.audit(tx, {
          adminId: userId,
          action: 'staff.mfa_enrolled',
          targetType: 'staff_member',
          targetId: s.id,
          before: null,
          after: { confirmedAt: now },
          reason: 'Authenticator set up',
        });
      }
      const session = await tx.adminSession.create({
        data: { staffId: s.id, tokenHash: hashToken(token), lastSeenAt: now, expiresAt },
      });
      await this.staff.audit(tx, {
        adminId: userId,
        action: 'staff.sign_in',
        targetType: 'admin_session',
        targetId: session.id,
        before: null,
        after: { expiresAt },
        reason: 'Console sign-in',
      });
    });
    await this.redis.del(failKey);
    return { token, role: s.role, expiresAt, idleTimeoutSeconds: ADMIN_IDLE_SECONDS };
  }

  /**
   * The staff member behind an admin token, or throws 401. Activity extends the idle timer unless
   * `background` (dashboard auto-refresh), so an open but unused console still times out.
   */
  async resolve(token: string, background: boolean): Promise<AdminPrincipal> {
    if (!token.startsWith(ADMIN_TOKEN_PREFIX)) throw signedOut();
    const now = new Date();
    const session = await this.prisma.adminSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: {
        staff: {
          include: {
            user: {
              select: {
                id: true,
                phone: true,
                name: true,
                language: true,
                roles: true,
                status: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });
    const idleSince = new Date(now.getTime() - ADMIN_IDLE_SECONDS * 1000);
    const user = session?.staff.user;
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now ||
      session.lastSeenAt <= idleSince ||
      !session.staff.active ||
      !user ||
      user.deletedAt ||
      user.status !== 'active'
    ) {
      throw signedOut();
    }
    if (!background) {
      await this.prisma.adminSession.update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      });
    }
    return {
      user: {
        id: user.id,
        phone: user.phone,
        name: user.name,
        language: user.language,
        roles: user.roles,
      },
      staff: { userId: user.id, staffId: session.staffId, role: session.staff.role },
      sessionId: session.id,
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
