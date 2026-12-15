import type { PrismaService } from '../../src/prisma/prisma.service.js';

/** Payouts need an approved KYC (prompt 19); tests about money flows start from one. */
export async function approvedKyc(prisma: PrismaService, sellerId: string): Promise<void> {
  // A reviewer is required for approval; any user id will do in tests.
  const { userId: reviewerId } = await prisma.sellerProfile.findUniqueOrThrow({
    where: { id: sellerId },
    select: { userId: true },
  });
  await prisma.sellerKyc.upsert({
    where: { sellerId },
    update: { status: 'approved', reviewerId },
    create: {
      sellerId,
      status: 'approved',
      legalName: 'Test Maker',
      panLast4: '234F',
      panVerified: true,
      bankToken: `fake_ba_${sellerId.slice(0, 8)}`,
      bankLast4: '9012',
      bankIfsc: 'SBIN0001234',
      submittedAt: new Date(),
      reviewedAt: new Date(),
      reviewerId,
    },
  });
  await prisma.sellerProfile.update({
    where: { id: sellerId },
    data: { verificationStatus: 'verified' },
  });
}
