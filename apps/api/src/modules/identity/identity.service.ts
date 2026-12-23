import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  type AuthSession,
  type CreateSessionRequest,
  givenName,
  type Me,
  type UpdateMeRequest,
} from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import type { Prisma, User } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  FirebaseVerifier,
  InvalidFirebaseTokenError,
  type VerifiedPhoneIdentity,
} from './firebase-verifier.js';
import { OtpService } from './otp/otp.service.js';
import { cancelDeletionTx } from '../privacy/deletion-tx.js';
import { hasRequiredConsents, recordDecisions } from '../privacy/consents.js';
import { TokenService } from './token.service.js';

export interface ClientInfo {
  ip?: string;
  userAgent?: string;
}

type UserWithSeller = User & { sellerProfile: { id: string } | null; consentRequired: boolean };

@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseVerifier,
    private readonly tokens: TokenService,
    private readonly analytics: AnalyticsService,
    private readonly otp: OtpService,
  ) {}

  /**
   * Exchanges a proof of the phone number for a Xatu session, creating the user if new. The
   * proof is a Firebase phone-auth ID token (SMS) or a single-use WhatsApp phone proof.
   */
  async createSession(input: CreateSessionRequest, client: ClientInfo): Promise<AuthSession> {
    const identity =
      input.phoneProof === undefined ? await this.verifyFirebase(input.firebaseIdToken) : null;

    const { user, isNewUser, deletionCancelled } = await this.prisma.$transaction(async (tx) => {
      // The proof is spent first, so two sign-ins racing with one proof get exactly one
      // winner. If anything below fails the transaction rolls back and the proof stays usable;
      // a refusal after the commit (assertCanSignIn) spends it, and the person asks for a new code.
      const found = identity
        ? await this.findOrCreateTx(tx, identity, input)
        : await this.findOrCreateByPhoneTx(
            tx,
            (await this.otp.consumeProofTx(tx, input.phoneProof ?? '')).phone,
            input,
          );
      // Signing in again during the cooling-off period cancels a scheduled deletion.
      const deletionCancelled =
        !found.user.deletedAt && found.user.deletionRequestedAt
          ? await cancelDeletionTx(tx, found.user.id)
          : false;
      if (input.consents?.length) await recordDecisions(tx, found.user.id, input.consents);
      const user = deletionCancelled ? { ...found.user, deletionRequestedAt: null } : found.user;
      return { user, isNewUser: found.isNewUser, deletionCancelled };
    });

    this.assertCanSignIn(user);
    if (isNewUser) {
      this.analytics.capture(user.id, 'buyer_signed_up', {
        language: user.language,
        method: identity ? 'sms' : 'whatsapp',
      });
    }
    const full = await this.loadUser(user.id);
    const session = await this.issueSession(
      full,
      { deviceName: input.deviceName, ...client },
      isNewUser,
    );
    return deletionCancelled ? { ...session, deletionCancelled } : session;
  }

  private async verifyFirebase(idToken: string | undefined): Promise<VerifiedPhoneIdentity> {
    try {
      if (idToken === undefined) throw new InvalidFirebaseTokenError('no token');
      return await this.firebase.verify(idToken);
    } catch (err) {
      if (err instanceof InvalidFirebaseTokenError) {
        throw new AppError(
          'invalid_firebase_token',
          'Could not verify your phone sign-in. Please try again.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      throw err;
    }
  }

  /**
   * WhatsApp sign-in: the phone proof shows the person holds this number, so the account with
   * this phone is theirs (its Firebase id, if any, is left alone). A new account has no Firebase
   * id until a later SMS sign-in links one.
   */
  private async findOrCreateByPhoneTx(
    tx: Prisma.TransactionClient,
    phone: string,
    input: CreateSessionRequest,
  ): Promise<{ user: User; isNewUser: boolean }> {
    const byPhone = await tx.user.findUnique({ where: { phone } });
    if (byPhone) return { user: byPhone, isNewUser: false };
    return { user: await this.createUserTx(tx, null, phone, input), isNewUser: true };
  }

  private async findOrCreateTx(
    tx: Prisma.TransactionClient,
    identity: { firebaseUid: string; phone: string },
    input: CreateSessionRequest,
  ): Promise<{ user: User; isNewUser: boolean }> {
    const byUid = await tx.user.findUnique({ where: { firebaseUid: identity.firebaseUid } });
    if (byUid) return { user: byUid, isNewUser: false };

    // Firebase has just proven ownership of this phone number, so link an existing
    // account with the same phone (e.g. a maker onboarded by the team) to this Firebase user.
    const byPhone = await tx.user.findUnique({ where: { phone: identity.phone } });
    if (
      byPhone &&
      env.AUTH_DEV_BYPASS &&
      (byPhone.firebaseUid === null || !/^(dev|seed)-/.test(byPhone.firebaseUid))
    ) {
      // The development login proves nothing about the phone, so it may never take over an
      // account that belongs to a real person: a real Firebase user, or someone who signed up
      // with a WhatsApp code (no Firebase id yet).
      throw new AppError(
        'invalid_firebase_token',
        'Development login cannot use this number.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (byPhone) {
      const linked = await tx.user.update({
        where: { id: byPhone.id },
        data: { firebaseUid: identity.firebaseUid },
      });
      return { user: linked, isNewUser: false };
    }

    const created = await this.createUserTx(tx, identity.firebaseUid, identity.phone, input);
    return { user: created, isNewUser: true };
  }

  private async createUserTx(
    tx: Prisma.TransactionClient,
    firebaseUid: string | null,
    phone: string,
    input: CreateSessionRequest,
  ): Promise<User> {
    const created = await tx.user.create({
      data: { firebaseUid, phone, language: input.language ?? 'ta' },
    });
    await tx.outboxEvent.create({
      data: {
        topic: 'identity.user_signed_up',
        aggregateId: created.id,
        payload: { userId: created.id },
      },
    });
    return created;
  }

  /** Rotates a refresh token. Reusing an already-rotated token revokes every session of that user. */
  async refresh(refreshToken: string, client: ClientInfo): Promise<AuthSession> {
    const hash = this.tokens.hashRefreshToken(refreshToken);
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: hash } });
    if (!session) throw invalidRefresh();

    if (session.revokedAt) {
      await this.revokeAllSessions(session.userId);
      this.logger.warn(
        `Refresh token reuse detected for user ${session.userId}; all sessions revoked`,
      );
      throw invalidRefresh();
    }
    if (session.expiresAt.getTime() <= Date.now()) throw invalidRefresh();

    // Conditional update so two concurrent refreshes cannot both succeed.
    const { count } = await this.prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeAllSessions(session.userId);
      throw invalidRefresh();
    }

    const user = await this.loadUser(session.userId);
    this.assertCanSignIn(user);
    const issued = await this.issueSession(
      user,
      { deviceName: session.deviceName ?? undefined, ...client },
      false,
    );
    const newSession = await this.prisma.session.findUniqueOrThrow({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(issued.refreshToken) },
      select: { id: true },
    });
    await this.prisma.session.update({
      where: { id: session.id },
      data: { replacedById: newSession.id },
    });
    return issued;
  }

  /** Revokes one session. Unknown or already-revoked tokens are ignored (logout is idempotent). */
  async logout(refreshToken: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** First names only, for public review lists ("Lakshmi"); null names become null. */
  async firstNames(userIds: string[]): Promise<Map<string, string | null>> {
    const rows = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((r) => [r.id, givenName(r.name)]));
  }

  // ── Devices (push tokens) ──

  /** Ties this device's push token to the user (a token that moved to another account moves). */
  async registerPushToken(userId: string, token: string, platform: 'android' | 'ios') {
    await this.prisma.deviceToken.upsert({
      where: { expoToken: token },
      create: { userId, expoToken: token, platform },
      update: { userId, platform },
    });
  }

  /** On sign-out: only the caller's own token is removed. */
  async removePushToken(userId: string, token: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({ where: { userId, expoToken: token } });
  }

  /** For notifications. */
  async pushTokensFor(userId: string): Promise<string[]> {
    const rows = await this.prisma.deviceToken.findMany({
      where: { userId },
      select: { expoToken: true },
    });
    return rows.map((r) => r.expoToken);
  }

  /** Expo said the app was uninstalled or the token is dead (DeviceNotRegistered). */
  async dropPushToken(token: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({ where: { expoToken: token } });
  }

  /** For notifications: reading language and the phone number for SMS fallback. */
  async contact(userId: string): Promise<{ language: 'ta' | 'en'; phone: string } | null> {
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { language: true, phone: true },
    });
    return u ? { language: u.language === 'en' ? 'en' : 'ta', phone: u.phone } : null;
  }

  async getMe(userId: string): Promise<Me> {
    return toMe(await this.loadUser(userId));
  }

  /** Only the name and the message language: everything else about an account has its own path. */
  async updateMe(userId: string, input: UpdateMeRequest): Promise<Me> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.language === undefined ? {} : { language: input.language }),
      },
    });
    return this.getMe(userId);
  }

  private async issueSession(
    user: UserWithSeller,
    meta: ClientInfo & { deviceName?: string },
    isNewUser: boolean,
  ): Promise<AuthSession> {
    const refreshToken = this.tokens.newRefreshToken();
    const refreshExpiresAt = new Date(
      Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    const data: Prisma.SessionUncheckedCreateInput = {
      userId: user.id,
      refreshTokenHash: this.tokens.hashRefreshToken(refreshToken),
      deviceName: meta.deviceName ?? null,
      ip: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
      expiresAt: refreshExpiresAt,
    };
    await this.prisma.session.create({ data });
    const access = await this.tokens.signAccessToken({ sub: user.id, roles: user.roles });
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt.toISOString(),
      refreshToken,
      refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
      user: toMe(user),
      isNewUser,
    };
  }

  private async loadUser(id: string): Promise<UserWithSeller> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id },
      include: { sellerProfile: { select: { id: true } } },
    });
    return { ...user, consentRequired: !(await hasRequiredConsents(this.prisma, id)) };
  }

  private assertCanSignIn(user: User): void {
    if (user.deletedAt) {
      throw new AppError('account_deleted', 'This account was deleted.', HttpStatus.FORBIDDEN);
    }
    if (user.deletionRequestedAt) {
      // Refresh tokens were revoked when the deletion was asked for; only a new phone
      // sign-in (which cancels the deletion) gets a session.
      throw new AppError('unauthorized', 'Please sign in again.', HttpStatus.UNAUTHORIZED);
    }
    if (user.status !== 'active') {
      throw new AppError('account_suspended', 'This account is suspended.', HttpStatus.FORBIDDEN);
    }
  }

  private async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

function toMe(user: UserWithSeller): Me {
  return {
    id: user.id,
    phone: user.phone,
    name: user.name,
    language: user.language,
    roles: user.roles,
    isSeller: user.sellerProfile !== null,
    consentRequired: user.consentRequired,
  };
}

function invalidRefresh(): AppError {
  return new AppError('invalid_refresh_token', 'Please sign in again.', HttpStatus.UNAUTHORIZED);
}
