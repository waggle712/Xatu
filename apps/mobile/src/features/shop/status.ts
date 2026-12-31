import type { KycView, SellerStatus } from '@xatu/shared';

/** Where a shop stands, in the maker's words. Each has a tag (`v.maker.status`) and a line (`shop.status`). */
export type ShopStage = SellerStatus | 'kyc_needed' | 'changes' | 'refused';

type Check = Pick<KycView, 'status' | 'refused'>;

/** What staff turned down, or null: sent back to correct, or refused. */
export function turnedDown(kyc: Check | undefined): 'changes' | 'refused' | null {
  if (kyc?.status !== 'rejected') return null;
  return kyc.refused ? 'refused' : 'changes';
}

/**
 * A shop waiting for review is only checked once its verification details are in, so a maker who
 * has not sent them is told that instead of "under review"; one whose details came back is told so.
 */
export function shopStage(status: SellerStatus, kyc: Check | undefined): ShopStage {
  if (status !== 'draft' && status !== 'kyc_pending') return status;
  const back = turnedDown(kyc);
  if (back) return back;
  const nothingSent = kyc?.status === 'not_started' || kyc?.status === 'expired';
  return status === 'kyc_pending' && nothingSent ? 'kyc_needed' : status;
}
