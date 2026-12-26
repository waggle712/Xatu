import { randomBytes } from 'node:crypto';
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
 * Outbox topic: bring a reel's video and cover files in line with its state (public while live or
 * about to be, private while it waits for staff, is held or removed; Rulings 24, 25). Written in the same transaction as
 * every change of moderation status; the handler (ReelsService.syncFiles) reads the reel's state
 * when it runs, so it is safe to repeat and events can't apply out of order.
 */
export const REEL_FILES_SYNC = 'reel.files_sync';

/**
 * Writes the REEL_FILES_SYNC event for this reel, inside the caller's transaction. The event
 * carries the suffix for the files' next public key (Ruling 28), chosen once here so a retry of
 * the same event reuses the same key. Returns the suffix.
 */
export async function queueReelFilesSync(
  tx: Prisma.TransactionClient,
  reelId: string,
): Promise<string> {
  const suffix = randomBytes(9).toString('base64url');
  await tx.outboxEvent.create({
    data: { topic: REEL_FILES_SYNC, aggregateId: reelId, payload: { reelId, suffix } },
  });
  return suffix;
}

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
   * True when this call did the hold; its files are then moved private through the outbox, in
   * the same transaction. For the report flows in the trust module.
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
    if (count > 0) await queueReelFilesSync(tx, reelId);
    return count > 0;
  }

  /** A comment people can read: live, not deleted, under a reel buyers can see. */
  visibleComment(
    commentId: string,
  ): Promise<{ id: string; userId: string; reel: { sellerId: string } } | null> {
    return this.prisma.reelComment.findFirst({
      where: {
        id: commentId,
        deletedAt: null,
        moderationStatus: 'live',
        reel: this.visibleWhere(),
      },
      select: { id: true, userId: true, reel: { select: { sellerId: true } } },
    });
  }

  /** Hides a live comment and takes it off the reel's count. True when this call did it. */
  async holdComment(
    tx: Prisma.TransactionClient,
    commentId: string,
    heldReason: string,
  ): Promise<boolean> {
    const { count } = await tx.reelComment.updateMany({
      where: { id: commentId, deletedAt: null, moderationStatus: 'live' },
      data: { moderationStatus: 'held', heldReason },
    });
    if (count === 0) return false;
    await tx.reel.updateMany({
      where: { comments: { some: { id: commentId } }, commentCount: { gt: 0 } },
      data: { commentCount: { decrement: 1 } },
    });
    return true;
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
