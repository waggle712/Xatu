import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { canTransitionKyc, type KycStatus, type KycView, type SubmitKyc } from '@xatu/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import { Prisma, type SellerKyc } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { VERIFICATION_PROVIDER, type VerificationProvider } from './verification.provider.js';

type Tx = Prisma.TransactionClient;
/** FSSAI registrations and licences are issued for at most 5 years (plus a little slack). */
const MAX_FSSAI_VALIDITY_MS = (5 * 366 + 31) * 24 * 60 * 60_000;

/** For payouts: only an approved KYC with a provider bank token. */
export interface PayoutDetails {
  ready: boolean;
  legalName: string | null;
  bankToken: string | null;
  bankLast4: string | null;
  bankIfsc: string | null;
}

/**
 * Seller KYC (prompt 19). Owns seller_kyc. The full PAN and bank account number go to the
 * verification provider and are never stored, logged or returned: only the last 4 characters,
 * the verified flag and the provider's bank token. The Verified badge
 * (seller_profiles.verification_status) follows the KYC: approved → verified.
 */
@Injectable()
export class KycService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(VERIFICATION_PROVIDER) private readonly verifier: VerificationProvider,
  ) {}

  async get(userId: string): Promise<KycView> {
    const shop = await this.ownShop(userId);
    const kyc = await this.prisma.sellerKyc.findUnique({ where: { sellerId: shop.id } });
    return toView(kyc, shop.requiresFssai);
  }

  async submit(userId: string, input: SubmitKyc): Promise<KycView> {
    const shop = await this.ownShop(userId);
    const current = await this.prisma.sellerKyc.findUnique({ where: { sellerId: shop.id } });
    const from: KycStatus = current?.status ?? 'not_started';
    if (!canTransitionKyc(from, 'submitted', 'seller')) {
      throw new AppError(
        'kyc_in_review',
        'Your details are being checked. You can change them after the check.',
        HttpStatus.CONFLICT,
      );
    }
    if (shop.requiresFssai && !input.fssaiNumber) {
      throw new AppError(
        'fssai_required',
        'Food makers need an FSSAI registration or licence number.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    // An FSSAI number always comes with its validity, a real future date: FSSAI registrations and
    // licences last 1 to 5 years. Staff check both against the licence before approving.
    if (input.fssaiNumber) {
      const until = input.fssaiValidUntil ? new Date(`${input.fssaiValidUntil}T00:00:00Z`) : null;
      const now = Date.now();
      if (!until || until.getTime() <= now || until.getTime() > now + MAX_FSSAI_VALIDITY_MS) {
        throw new AppError(
          'fssai_validity_invalid',
          'Enter the valid-until date printed on your FSSAI certificate.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
    }
    const payout = await this.checkPayoutDetails(input);
    const data = {
      status: 'submitted' as const,
      legalName: input.legalName,
      ...payout,
      fssaiNumber: input.fssaiNumber ?? null,
      fssaiValidUntil: input.fssaiValidUntil
        ? new Date(`${input.fssaiValidUntil}T00:00:00Z`)
        : null,
      rejectionReason: null,
      refused: false,
      submittedAt: new Date(),
      reviewedAt: null,
      reviewerId: null,
    };
    const kyc = await this.prisma.$transaction(async (tx) => {
      const row = await tx.sellerKyc.upsert({
        where: { sellerId: shop.id },
        create: { sellerId: shop.id, ...data },
        update: data,
      });
      // New details need a new check: the badge (and payouts) wait for it.
      await tx.sellerProfile.update({
        where: { id: shop.id },
        data: { verificationStatus: 'pending' },
      });
      return row;
    });
    return toView(kyc, shop.requiresFssai);
  }

  /** The PAN and bank columns to store: checked with the provider, or nothing on a manual site. */
  private async checkPayoutDetails(input: SubmitKyc) {
    if (!payoutDetailsRequired()) {
      // Data nobody can use yet is not taken, even from an app that sends it.
      return {
        panLast4: null,
        panVerified: false,
        bankToken: null,
        bankLast4: null,
        bankIfsc: null,
      };
    }
    const { pan, bankAccountNumber, ifsc } = input;
    if (!pan || !bankAccountNumber || !ifsc) {
      throw new AppError(
        'payout_details_required',
        'Add your PAN, bank account number and IFSC.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const checked = await this.verifier.verifyPan(pan, input.legalName);
    if (!checked.valid || !checked.nameMatches) {
      throw new AppError(
        'pan_not_verified',
        checked.valid
          ? "The PAN doesn't match the name you gave. Use the name exactly as on your PAN card."
          : "We couldn't verify this PAN. Check it and try again.",
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    const bank = await this.verifier.tokenizeBankAccount(bankAccountNumber, ifsc, input.legalName);
    if (!bank.valid || !bank.token) {
      throw new AppError(
        'bank_not_verified',
        "We couldn't verify this bank account. Check the number and IFSC.",
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    return {
      panLast4: pan.slice(-4),
      panVerified: true,
      bankToken: bank.token,
      bankLast4: bankAccountNumber.slice(-4),
      bankIfsc: ifsc,
    };
  }

  // ── Staff (the admin module calls these, audits and checks roles) ──

  async queue(status: KycStatus | undefined) {
    return this.prisma.sellerKyc.findMany({
      where: status ? { status } : { status: { in: ['submitted', 'in_review'] } },
      include: { seller: { select: { handle: true, businessName: true, city: true } } },
      // Waiting ones oldest first; decided ones newest first.
      orderBy: {
        submittedAt:
          status && ['approved', 'rejected', 'expired'].includes(status) ? 'desc' : 'asc',
      },
      take: 100,
    });
  }

  async row(tx: Tx, sellerId: string): Promise<SellerKyc | null> {
    return tx.sellerKyc.findUnique({ where: { sellerId } });
  }

  /** Compare-and-set a staff transition; keeps the Verified badge in step. */
  async move(
    tx: Tx,
    sellerId: string,
    from: KycStatus,
    to: KycStatus,
    staffUserId: string,
    turnedDown?: { reason: string; refused: boolean },
  ): Promise<SellerKyc> {
    if (!canTransitionKyc(from, to, 'staff')) throw invalidKyc();
    const { count } = await tx.sellerKyc.updateMany({
      where: { sellerId, status: from },
      data: {
        status: to,
        reviewerId: staffUserId,
        reviewedAt: to === 'in_review' ? null : new Date(),
        rejectionReason: to === 'rejected' ? (turnedDown?.reason ?? null) : null,
        refused: to === 'rejected' && (turnedDown?.refused ?? false),
      },
    });
    if (count !== 1) throw invalidKyc();
    if (to === 'approved' || to === 'rejected') {
      await tx.sellerProfile.update({
        where: { id: sellerId },
        data: { verificationStatus: to === 'approved' ? 'verified' : 'rejected' },
      });
    }
    return tx.sellerKyc.findUniqueOrThrow({ where: { sellerId } });
  }

  /** Nightly: an approved KYC whose FSSAI validity ended expires (badge and payouts stop). */
  async expireDue(now = new Date()): Promise<number> {
    const due = await this.prisma.sellerKyc.findMany({
      where: { status: 'approved', fssaiValidUntil: { lt: now } },
      select: { sellerId: true },
    });
    for (const { sellerId } of due) {
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.sellerKyc.updateMany({
          where: { sellerId, status: 'approved' },
          data: { status: 'expired' },
        });
        if (count === 1) {
          await tx.sellerProfile.update({
            where: { id: sellerId },
            data: { verificationStatus: 'unverified' },
          });
        }
      });
    }
    return due.length;
  }

  /** For finance: payouts only to sellers with an approved KYC and a provider bank token. */
  async payoutDetails(sellerIds: string[]): Promise<Map<string, PayoutDetails>> {
    const rows = await this.prisma.sellerKyc.findMany({ where: { sellerId: { in: sellerIds } } });
    const out = new Map<string, PayoutDetails>();
    for (const id of sellerIds) {
      const k = rows.find((r) => r.sellerId === id);
      out.set(id, {
        ready: !!k && k.status === 'approved' && !!k.bankToken,
        legalName: k?.legalName ?? null,
        bankToken: k?.status === 'approved' ? k.bankToken : null,
        bankLast4: k?.bankLast4 ?? null,
        bankIfsc: k?.bankIfsc ?? null,
      });
    }
    return out;
  }

  /**
   * For catalog: food can go live only once staff approved the maker's KYC with an FSSAI number
   * that hasn't lapsed. A self-submitted, unchecked number is not enough (security review).
   */
  async hasFssai(sellerId: string, now = new Date()): Promise<boolean> {
    const k = await this.prisma.sellerKyc.findUnique({
      where: { sellerId },
      select: { fssaiNumber: true, status: true, fssaiValidUntil: true },
    });
    // No validity date means not valid (it would never expire).
    return (
      k?.status === 'approved' &&
      !!k.fssaiNumber &&
      !!k.fssaiValidUntil &&
      k.fssaiValidUntil.getTime() >= now.getTime()
    );
  }

  private async ownShop(userId: string): Promise<{ id: string; requiresFssai: boolean }> {
    const shop = await this.prisma.sellerProfile.findUnique({
      where: { userId },
      select: { id: true, category: { select: { requiresFssai: true } } },
    });
    if (!shop) {
      throw new AppError('shop_required', 'Open your shop first.', HttpStatus.NOT_FOUND);
    }
    return { id: shop.id, requiresFssai: shop.category?.requiresFssai ?? false };
  }
}

/** PAN and bank account are needed only where a provider can check them (env). */
function payoutDetailsRequired(): boolean {
  return env.VERIFICATION_PROVIDER !== 'manual';
}

function invalidKyc(): AppError {
  return new AppError(
    'invalid_kyc_status',
    'These details can no longer be changed that way.',
    HttpStatus.CONFLICT,
  );
}

/** Staff and audit views: never the bank token. */
export function kycAuditView(k: SellerKyc | null) {
  if (!k) return null;
  const { bankToken: _token, ...rest } = k;
  return { ...rest, bankToken: k.bankToken ? '[token]' : null };
}

export function toView(k: SellerKyc | null, fssaiRequired: boolean): KycView {
  return {
    status: k?.status ?? 'not_started',
    legalName: k?.legalName ?? null,
    panLast4: k?.panLast4 ?? null,
    panVerified: k?.panVerified ?? false,
    bankLast4: k?.bankLast4 ?? null,
    bankIfsc: k?.bankIfsc ?? null,
    fssaiRequired,
    payoutDetailsRequired: payoutDetailsRequired(),
    fssaiNumber: k?.fssaiNumber ?? null,
    fssaiValidUntil: k?.fssaiValidUntil ? k.fssaiValidUntil.toISOString().slice(0, 10) : null,
    rejectionReason: k?.rejectionReason ?? null,
    refused: k?.refused ?? false,
    submittedAt: k?.submittedAt?.toISOString() ?? null,
    reviewedAt: k?.reviewedAt?.toISOString() ?? null,
  };
}
