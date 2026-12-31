import { notificationTarget } from './api';

const ID = '0192f0a4-0000-7000-8000-000000000001';

describe('notificationTarget (shop chat)', () => {
  it('opens the conversation for both the buyer and the seller template', () => {
    for (const template of ['shop_chat_message', 'shop_chat_message_seller']) {
      expect(notificationTarget({ template, orderId: null, conversationId: ID })).toBe(
        `/messages/${ID}`,
      );
    }
  });

  it('falls back to the right inbox when there is no valid id', () => {
    expect(
      notificationTarget({
        template: 'shop_chat_message_seller',
        orderId: null,
        conversationId: 'x',
      }),
    ).toBe('/messages?role=seller');
    expect(notificationTarget({ template: 'shop_chat_message', orderId: null })).toBe('/messages');
  });
});

describe('notificationTarget (customise a product)', () => {
  it('opens the request for the right side, and the order once it is paid', () => {
    const at = (template: string, over: object = { requestId: ID }) =>
      notificationTarget({ template, orderId: null, ...over });
    expect(at('customise_request_for_seller')).toBe(`/shop/customisation/${ID}`);
    expect(at('customise_approved_for_buyer')).toBe(`/customisation/${ID}`);
    expect(at('customise_paid_for_seller', { orderId: ID })).toBe(`/shop/order/${ID}`);
    expect(at('customise_started_for_buyer', { orderId: ID })).toBe(`/order/${ID}`);
    expect(at('customise_approved_for_buyer', { requestId: '../settings' })).toBeNull();
  });
});

describe('notificationTarget (what staff decided about a shop)', () => {
  it('opens what to correct, or the shop', () => {
    const to = (template: string) => notificationTarget({ template, orderId: null });
    for (const d of ['changes', 'refused']) expect(to(`shop_${d}_for_seller`)).toBe('/shop/kyc');
    for (const d of ['open', 'verified', 'suspended', 'reinstated'])
      expect(to(`shop_${d}_for_seller`)).toBe('/shop');
  });
});
