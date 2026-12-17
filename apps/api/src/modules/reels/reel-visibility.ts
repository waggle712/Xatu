import { Injectable, Module } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * THE rule for "a buyer may see this reel", in both forms. Keep the two in step: a test
 * (reels-feed e2e "the SQL visibility rule matches visibleWhere()") compares them on real rows.
 *
 * - `visibleWhere()` for Prisma queries.
 * - `REEL_VISIBLE_SQL` for raw SQL, with the reel aliased `r` and its shop (seller_profiles) `s`.
 */
export const REEL_VISIBLE_SQL = Prisma.sql`r.deleted_at IS NULL
  AND r.moderation_status = 'live' AND s.status = 'active'`;

/**
 * Small on purpose (Prisma only), so profiles-facing routes and shop chat can check a reel without
 * importing the reels module (which already imports theirs).
 */
@Injectable()
export class ReelVisibility {
  constructor(private readonly prisma: PrismaService) {}

  visibleWhere(): Prisma.ReelWhereInput {
    return { deletedAt: null, moderationStatus: 'live', seller: { status: 'active' } };
  }

  /**
   * Holds a reel that is live (a held, removed or deleted one is left as it is) and says why.
   * True when this call did the hold. For the report flows in the trust module.
   */
  async holdLive(
    tx: Prisma.TransactionClient,
    reelId: string,
    heldReason: string,
  ): Promise<boolean> {
    const { count } = await tx.reel.updateMany({
      where: { id: reelId, deletedAt: null, moderationStatus: 'live' },
      data: { moderationStatus: 'held', heldReason },
    });
    return count > 0;
  }

  /** The shop of a reel buyers can see, or null (unknown, hidden, deleted or shop not active). */
  async visibleReelSellerId(reelId: string): Promise<string | null> {
    const reel = await this.prisma.reel.findFirst({
      where: { id: reelId, ...this.visibleWhere() },
      select: { sellerId: true },
    });
    return reel?.sellerId ?? null;
  }
}

@Module({ providers: [ReelVisibility], exports: [ReelVisibility] })
export class ReelVisibilityModule {}
