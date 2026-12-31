import { HttpStatus, Injectable } from '@nestjs/common';
import type { AdminKycItem, kycDecisionSchema, KycStatus } from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import { StaffService } from '../admin/staff.service.js';
import { KycService, kycAuditView, toView } from '../profiles/kyc.service.js';
import { ProfilesService, type ShopDecision } from '../profiles/profiles.service.js';

type KycDecision = z.output<typeof kycDecisionSchema>;

const AUDIT_ACTION = {
  approve: 'kyc.approve',
  reject: 'kyc.reject',
  refuse: 'kyc.refuse',
} as const satisfies Record<KycDecision['decision'], string>;

/**
 * Staff side of seller KYC (prompt 19): the queue and approve / send back / refuse, audited. Nobody
 * decides about their own shop, and the maker is told about every decision. Approving gives
 * the Verified maker badge and lets payouts through, and opens a shop that is still waiting for
 * review (one review covers both); the bank token never leaves the server.
 */
@Injectable()
export class KycReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly kyc: KycService,
    private readonly staff: StaffService,
    private readonly profiles: ProfilesService,
    private readonly rows: AdminRowsService,
  ) {}

  async queue(by: StaffUser, status?: KycStatus): Promise<{ items: AdminKycItem[] }> {
    const rows = await this.kyc.queue(status);
    const shops = new Map(
      (
        await this.rows.sellers(by.role, { where: { id: { in: rows.map((r) => r.sellerId) } } })
      ).map((s) => [s.id, s]),
    );
    return {
      items: rows.map((r) => {
        const shop = shops.get(r.sellerId);
        return {
          ...toView(r, !!r.fssaiNumber),
          sellerId: r.sellerId,
          shop: {
            handle: r.seller.handle,
            businessName: r.seller.businessName,
            city: r.seller.city,
          },
          photoUrl: shop?.photoUrl ?? null,
          ownerName: shop?.ownerName ?? null,
          areaName: shop?.areaName ?? null,
          shopStatus: shop?.status ?? '',
          categoryName: shop?.categoryName ?? null,
        };
      }),
    };
  }

  /** Picks the case up (submitted → in review) if needed, then decides it, in one transaction. */
  async decide(staff: StaffUser, sellerId: string, input: KycDecision) {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.kyc.row(tx, sellerId);
      if (!before) {
        throw new AppError(
          'kyc_not_found',
          'No details were sent for this shop.',
          HttpStatus.NOT_FOUND,
        );
      }
      const ownerId = await this.profiles.ownerIdTx(tx, sellerId);
      this.staff.assertNotOwnShop(staff, ownerId);
      if (before.status === 'submitted') {
        await this.kyc.move(tx, sellerId, 'submitted', 'in_review', staff.userId);
      }
      const after = await this.kyc.move(
        tx,
        sellerId,
        'in_review',
        input.decision === 'approve' ? 'approved' : 'rejected',
        staff.userId,
        input.decision === 'approve'
          ? undefined
          : { reason: input.reason, refused: input.decision === 'refuse' },
      );
      await this.staff.audit(tx, {
        adminId: staff.userId,
        action: AUDIT_ACTION[input.decision],
        targetType: 'seller_kyc',
        targetId: sellerId,
        before: kycAuditView(before),
        after: kycAuditView(after),
        reason: input.decision === 'approve' ? input.note : input.reason,
      });
      let told: ShopDecision = input.decision === 'refuse' ? 'refused' : 'changes';
      if (input.decision === 'approve') {
        const opened = await this.profiles.approveWaitingShopTx(tx, sellerId);
        told = opened ? 'open' : 'verified';
        if (opened) {
          const shopView = (s: typeof opened.before) => ({ id: s.id, status: s.status });
          await this.staff.audit(tx, {
            adminId: staff.userId,
            action: 'seller.approve',
            targetType: 'seller',
            targetId: sellerId,
            before: shopView(opened.before),
            after: shopView(opened.after),
            reason: input.note,
          });
        }
      }
      await this.profiles.tellOwnerTx(tx, { sellerId, ownerId, decision: told });
      return toView(after, !!after.fssaiNumber);
    });
  }
}
