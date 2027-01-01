import { describe, expect, it } from 'vitest';
import { analyticsEvents, FEATURE_FLAGS, parseAnalyticsEvent } from './analytics.ts';

describe('analytics events', () => {
  it('defines exactly the pilot, media, discovery, social and login-code events', () => {
    expect(Object.keys(analyticsEvents).sort()).toEqual(
      [
        'buyer_signed_up',
        'feed_item_opened',
        'media_upload_failed',
        'media_upload_started',
        'media_upload_succeeded',
        'order_delivered',
        'order_paid',
        'product_draft_started',
        'product_listed',
        'product_viewed',
        'quick_view_opened',
        'reel_commented',
        'search_performed',
        'seller_signed_up',
        'product_saved',
        'product_unsaved',
        'shop_followed',
        'shop_unfollowed',
        'share_tapped',
        'share_link_opened',
        'festival_opened',
        'play_started',
        'play_finished',
        'app_update',
        'report_submitted',
        'cart_item_added',
        'order_created',
        'order_failed',
        'order_cancelled',
        'payment_started',
        'order_accepted',
        'order_rejected',
        'chat_message_sent',
        'fresh_rail_viewed',
        'batch_posted',
        'batch_sold_out',
        'reorder_tapped',
        'batch_push_sent',
        'batch_push_opened',
        'custom_request_created',
        'custom_quote_sent',
        'custom_quote_accepted',
        'custom_order_placed',
        'preorder_window_opened',
        'preorder_placed',
        'gift_order_placed',
        'gift_claimed',
        'gift_recipient_signed_up',
        'group_order_created',
        'group_order_joined',
        'group_order_closed',
        'otp_sent',
        'otp_sms_fallback',
        'guest_started',
        'sign_in_asked',
      ].sort(),
    );
  });

  it('accepts valid properties', () => {
    expect(
      parseAnalyticsEvent('order_paid', {
        order_id: '0196f0a0-0000-7000-8000-000000000001',
        seller_id: '0196f0a0-0000-7000-8000-000000000002',
        total_paise: 45000,
        fulfilment_mode: 'pickup',
      }),
    ).toMatchObject({ total_paise: 45000 });
  });

  it('rejects money that is not integer paise', () => {
    expect(() =>
      parseAnalyticsEvent('order_paid', {
        order_id: '0196f0a0-0000-7000-8000-000000000001',
        seller_id: '0196f0a0-0000-7000-8000-000000000002',
        total_paise: 450.5,
        fulfilment_mode: 'pickup',
      }),
    ).toThrow();
  });

  it('buyer_signed_up says how the phone was proved: whatsapp or sms', () => {
    for (const method of ['whatsapp', 'sms'] as const) {
      expect(parseAnalyticsEvent('buyer_signed_up', { language: 'ta', method })).toEqual({
        language: 'ta',
        method,
      });
    }
    expect(() =>
      parseAnalyticsEvent('buyer_signed_up', { language: 'ta', method: 'email' } as never),
    ).toThrow();
    expect(() => parseAnalyticsEvent('buyer_signed_up', { language: 'ta' } as never)).toThrow();
  });

  it('rejects unknown properties, so personal data cannot slip in', () => {
    expect(() =>
      parseAnalyticsEvent('buyer_signed_up', {
        language: 'ta',
        method: 'sms',
        phone: '+919876543210',
      } as never),
    ).toThrow();
  });

  it('never has a property that looks like personal data', () => {
    const banned = /phone|name|address|email|pincode/i;
    for (const schema of Object.values(analyticsEvents)) {
      for (const key of Object.keys(schema.shape)) expect(key).not.toMatch(banned);
    }
  });

  it('media failure events carry a known reason only', () => {
    expect(
      parseAnalyticsEvent('media_upload_failed', {
        purpose: 'shop_cover',
        reason: 'rejected',
        reject_reason: 'too_small',
      }),
    ).toMatchObject({ reason: 'rejected' });
    expect(() =>
      parseAnalyticsEvent('media_upload_failed', {
        purpose: 'shop_cover',
        reason: 'oops',
      } as never),
    ).toThrow();
  });

  it('feature flags default to off', () => {
    const on = Object.entries(FEATURE_FLAGS)
      .filter(([, f]) => f.default)
      .map(([name]) => name)
      .sort();
    // The first release: no ordering, paying or maker orders until the server opens them.
    expect(on).toEqual(['catalog', 'discovery', 'guest_browsing', 'seller_onboarding', 'social']);
  });
});
