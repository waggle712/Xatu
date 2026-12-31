import type { KycStatus, MyShop, SellerProductCard } from '@xatu/shared';

export type SetupStep = 'details' | 'location' | 'hours' | 'product' | 'kyc';
export interface Step {
  key: SetupStep;
  done: boolean;
}

const DETAILS = ['category', 'story'];
const LOCATION = ['area', 'pickup_address', 'location'];
const KYC_SENT: readonly KycStatus[] = ['submitted', 'in_review', 'approved'];

/** Enough for buyers (and the review) to see what it is: opening the form alone makes an empty one. */
export const isShowable = (p: SellerProductCard): boolean =>
  !!p.title?.trim() && p.photo !== null && p.fromPricePaise > 0;

/**
 * What a maker does before the shop can be sent, in the order it is easiest. Undefined means still
 * loading: such a step is not done yet. Without products in this app, there is no product step.
 */
export function setupSteps(
  shop: Pick<MyShop, 'missingForSubmit'>,
  kyc: KycStatus | undefined,
  products: SellerProductCard[] | undefined,
  catalog: boolean,
): Step[] {
  const missing = shop.missingForSubmit;
  return [
    { key: 'details', done: !missing.some((m) => DETAILS.includes(m)) },
    { key: 'location', done: !missing.some((m) => LOCATION.includes(m)) },
    { key: 'hours', done: !missing.includes('opening_hours') },
    ...(catalog ? [{ key: 'product' as const, done: (products ?? []).some(isShowable) }] : []),
    { key: 'kyc', done: !!kyc && KYC_SENT.includes(kyc) },
  ];
}
