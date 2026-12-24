import { shopStatusKey } from './status';

it('tells a maker waiting for review to verify when nothing was sent yet', () => {
  for (const kyc of ['not_started', 'rejected', 'expired'] as const)
    expect(shopStatusKey('kyc_pending', kyc)).toBe('shop.status.kyc_needed');
});

it('says "in review" once the details are sent, or while they load', () => {
  for (const kyc of ['submitted', 'in_review', 'approved', undefined] as const)
    expect(shopStatusKey('kyc_pending', kyc)).toBe('shop.status.kyc_pending');
});

it('leaves every other status alone', () => {
  expect(shopStatusKey('draft', 'not_started')).toBe('shop.status.draft');
  expect(shopStatusKey('active', 'expired')).toBe('shop.status.active');
});
