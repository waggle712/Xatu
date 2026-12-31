import { shopStage } from './status';

it('tells a maker waiting for review to send their details when nothing was sent yet', () => {
  for (const status of ['not_started', 'expired'] as const)
    expect(shopStage('kyc_pending', { status })).toBe('kyc_needed');
});

it('says "under review" once the details are sent, or while they load', () => {
  for (const status of ['submitted', 'in_review', 'approved'] as const)
    expect(shopStage('kyc_pending', { status })).toBe('kyc_pending');
  expect(shopStage('kyc_pending', undefined)).toBe('kyc_pending');
});

it('tells a correction apart from a refusal, before and after the shop was sent', () => {
  for (const shop of ['draft', 'kyc_pending'] as const) {
    expect(shopStage(shop, { status: 'rejected' })).toBe('changes');
    expect(shopStage(shop, { status: 'rejected', refused: false })).toBe('changes');
    expect(shopStage(shop, { status: 'rejected', refused: true })).toBe('refused');
  }
});

it('leaves every other status alone', () => {
  expect(shopStage('draft', { status: 'not_started' })).toBe('draft');
  expect(shopStage('active', { status: 'rejected' })).toBe('active');
  expect(shopStage('suspended', { status: 'approved' })).toBe('suspended');
});
