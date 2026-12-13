import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Cancels a scheduled account deletion (the person signed in again during the cooling-off
 * period). The shop comes back paused, so the maker reopens it when ready. Runs inside the
 * sign-in transaction. Returns false if there was nothing to cancel.
 */
export async function cancelDeletionTx(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<boolean> {
  // Lock the user row so a wipe running at the same moment can't interleave.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  const open = await tx.accountDeletion.findFirst({
    where: { userId, cancelledAt: null, completedAt: null },
  });
  await tx.user.update({ where: { id: userId }, data: { deletionRequestedAt: null } });
  if (!open) return false;
  await tx.accountDeletion.update({ where: { id: open.id }, data: { cancelledAt: new Date() } });
  if (open.shopStatusBefore) {
    // An open shop comes back paused; a shop still being set up goes back where it was.
    const back = open.shopStatusBefore === 'active' ? 'paused' : open.shopStatusBefore;
    await tx.sellerProfile.updateMany({
      where: { userId, status: 'closed' },
      data: { status: back },
    });
  }
  await tx.outboxEvent.create({
    data: { topic: 'identity.deletion_cancelled', aggregateId: userId, payload: { userId } },
  });
  return true;
}
