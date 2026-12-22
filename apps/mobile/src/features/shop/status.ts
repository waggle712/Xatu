import type { KycStatus, SellerStatus } from '@xatu/shared';

const NOTHING_SENT: readonly KycStatus[] = ['not_started', 'rejected', 'expired'];

/**
 * The line under the shop's name. A shop waiting for review is only checked once its verification
 * details are in, so a maker who has not sent them is told that instead of "in review".
 */
export function shopStatusKey(status: SellerStatus, kyc: KycStatus | undefined): string {
  return status === 'kyc_pending' && kyc && NOTHING_SENT.includes(kyc)
    ? 'shop.status.kyc_needed'
    : `shop.status.${status}`;
}
