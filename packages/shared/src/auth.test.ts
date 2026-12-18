import { describe, expect, it } from 'vitest';
import { otpStartRequestSchema, otpVerifyRequestSchema } from './auth.ts';
import { SERVER_FEATURES, flagDefault } from './flags.ts';

describe('WhatsApp login code contracts', () => {
  it('start takes only an Indian mobile number', () => {
    expect(otpStartRequestSchema.parse({ phone: '+919876543210' })).toEqual({
      phone: '+919876543210',
    });
    for (const phone of ['+15551234567', '+915876543210', '9876543210', '+9198765432101']) {
      expect(otpStartRequestSchema.safeParse({ phone }).success, phone).toBe(false);
    }
  });

  it('start keeps ta or en and drops any other language (the server then uses Tamil)', () => {
    expect(otpStartRequestSchema.parse({ phone: '+919876543210', language: 'en' }).language).toBe(
      'en',
    );
    expect(
      otpStartRequestSchema.parse({ phone: '+919876543210', language: 'fr' }).language,
    ).toBeUndefined();
  });

  it('verify takes a challenge id and exactly 6 digits', () => {
    const challengeId = '0196f0a0-0000-7000-8000-000000000001';
    expect(otpVerifyRequestSchema.safeParse({ challengeId, code: '012345' }).success).toBe(true);
    for (const code of ['12345', '1234567', '12345a', ' 123456']) {
      expect(otpVerifyRequestSchema.safeParse({ challengeId, code }).success, code).toBe(false);
    }
    expect(otpVerifyRequestSchema.safeParse({ challengeId: 'x', code: '123456' }).success).toBe(
      false,
    );
  });

  it('whatsapp_otp is a feature flag that starts off', () => {
    expect(SERVER_FEATURES).toContain('whatsapp_otp');
    expect(flagDefault('whatsapp_otp')).toBe(false);
  });
});
