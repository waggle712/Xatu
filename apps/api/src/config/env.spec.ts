import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://x:y@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  FIREBASE_PROJECT_ID: 'p',
  JWT_SECRET: 'x'.repeat(40),
};

describe('payment settings', () => {
  it('refuses live Razorpay keys (test mode only until launch sign-off)', () => {
    expect(() =>
      loadEnv({ ...base, RAZORPAY_KEY_ID: 'rzp_live_abc', RAZORPAY_KEY_SECRET: 's' }),
    ).toThrow(/live Razorpay keys are refused/);
    expect(() =>
      loadEnv({ ...base, RAZORPAY_KEY_ID: 'something_else', RAZORPAY_KEY_SECRET: 's' }),
    ).toThrow(/test key/);
  });

  it('needs both key id and secret, or neither', () => {
    expect(() => loadEnv({ ...base, RAZORPAY_KEY_ID: 'rzp_test_abc' })).toThrow(/both/);
    expect(loadEnv({ ...base }).RAZORPAY_KEY_ID).toBe('');
    expect(
      loadEnv({ ...base, RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: 's' })
        .RAZORPAY_KEY_ID,
    ).toBe('rzp_test_abc');
  });
});

describe('maker checks', () => {
  const live = {
    ...base,
    NODE_ENV: 'production',
    MEDIA_STORAGE: 'r2',
    R2_ACCOUNT_ID: 'a',
    R2_ACCESS_KEY_ID: 'b',
    R2_SECRET_ACCESS_KEY: 'c',
    R2_BUCKET: 'd',
    MEDIA_PUBLIC_BASE_URL: 'https://img.example.in',
    PICKUP_CODE_SECRET: 'y'.repeat(40),
    OTP_CODE_SECRET: 'z'.repeat(40),
    STAFF_MFA_KEY: Buffer.alloc(32).toString('base64'),
  };

  it('a live server starts with manual checks and no payments, never with the fake verifier', () => {
    expect(() => loadEnv(live)).toThrow(/fake KYC/);
    expect(loadEnv({ ...live, VERIFICATION_PROVIDER: 'manual' }).VERIFICATION_PROVIDER).toBe(
      'manual',
    );
  });

  it('manual checks are refused together with payment keys', () => {
    expect(() =>
      loadEnv({
        ...live,
        VERIFICATION_PROVIDER: 'manual',
        RAZORPAY_KEY_ID: 'rzp_test_abc',
        RAZORPAY_KEY_SECRET: 's',
      }),
    ).toThrow(/cannot be used with payments/);
  });
});

describe('reels settings', () => {
  it('refuses a REELS_MAX_BYTES the upload request could never carry', () => {
    expect(loadEnv({ ...base }).REELS_MAX_BYTES).toBe(41943040);
    expect(loadEnv({ ...base, REELS_MAX_BYTES: String(100 * 1024 * 1024) }).REELS_MAX_BYTES).toBe(
      100 * 1024 * 1024,
    );
    expect(() => loadEnv({ ...base, REELS_MAX_BYTES: String(100 * 1024 * 1024 + 1) })).toThrow();
  });

  it('keeps nearby feed reels for 60 days by default', () => {
    expect(loadEnv({ ...base }).REELS_FEED_MAX_AGE_DAYS).toBe(60);
    expect(loadEnv({ ...base, REELS_FEED_MAX_AGE_DAYS: '30' }).REELS_FEED_MAX_AGE_DAYS).toBe(30);
  });
});

describe('WhatsApp login code settings', () => {
  const meta = {
    WHATSAPP_PROVIDER: 'meta',
    WHATSAPP_PHONE_NUMBER_ID: '1234567890',
    WHATSAPP_ACCESS_TOKEN: 'token',
    WHATSAPP_OTP_TEMPLATE: 'login_code',
    WHATSAPP_GRAPH_VERSION: 'v23.0',
  };

  it('uses the fake sender by default; an empty OTP_CODE_SECRET counts as unset', () => {
    expect(loadEnv({ ...base }).WHATSAPP_PROVIDER).toBe('fake');
    expect(loadEnv({ ...base, OTP_CODE_SECRET: '' }).OTP_CODE_SECRET).toBeUndefined();
  });

  it('meta needs every Meta setting', () => {
    expect(loadEnv({ ...base, ...meta }).WHATSAPP_PROVIDER).toBe('meta');
    for (const key of Object.keys(meta).filter((k) => k !== 'WHATSAPP_PROVIDER')) {
      expect(() => loadEnv({ ...base, ...meta, [key]: '' }), key).toThrow(
        new RegExp(`WHATSAPP_PROVIDER=meta needs ${key}`),
      );
    }
  });

  it('checks the Graph version and number id shapes', () => {
    expect(() => loadEnv({ ...base, ...meta, WHATSAPP_GRAPH_VERSION: '23' })).toThrow(
      /WHATSAPP_GRAPH_VERSION/,
    );
    expect(() => loadEnv({ ...base, ...meta, WHATSAPP_PHONE_NUMBER_ID: '+9198' })).toThrow(
      /WHATSAPP_PHONE_NUMBER_ID/,
    );
  });

  it('needs a long OTP_CODE_SECRET in production', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      MEDIA_STORAGE: 'r2',
      R2_ACCOUNT_ID: 'a',
      R2_ACCESS_KEY_ID: 'b',
      R2_SECRET_ACCESS_KEY: 'c',
      R2_BUCKET: 'd',
      MEDIA_PUBLIC_BASE_URL: 'https://img.example.in',
      ALLOW_FAKE_KYC: 'true',
      PICKUP_CODE_SECRET: 'p'.repeat(40),
      STAFF_MFA_KEY: Buffer.alloc(32).toString('base64'),
    };
    expect(() => loadEnv(prod)).toThrow(/OTP_CODE_SECRET is required in production/);
    expect(() => loadEnv({ ...prod, OTP_CODE_SECRET: 'short' })).toThrow(/OTP_CODE_SECRET/);
    expect(loadEnv({ ...prod, OTP_CODE_SECRET: 's'.repeat(40) }).OTP_CODE_SECRET).toHaveLength(40);
  });
});

describe('FIREBASE_SERVICE_ACCOUNT', () => {
  const key = {
    type: 'service_account',
    project_id: 'p',
    client_email: 'api@p.iam.gserviceaccount.com',
    private_key: 'PRIVATE-VALUE',
  };

  it('is optional, and accepts the key file of the same project', () => {
    expect(loadEnv({ ...base }).FIREBASE_SERVICE_ACCOUNT).toBeUndefined();
    expect(loadEnv({ ...base, FIREBASE_SERVICE_ACCOUNT: '' }).FIREBASE_SERVICE_ACCOUNT).toBe(
      undefined,
    );
    expect(
      loadEnv({ ...base, FIREBASE_SERVICE_ACCOUNT: JSON.stringify(key) }).FIREBASE_SERVICE_ACCOUNT,
    ).toEqual({ projectId: 'p', clientEmail: key.client_email, privateKey: 'PRIVATE-VALUE' });
  });

  it.each([
    ['not JSON', 'PRIVATE-VALUE{'],
    ['incomplete', JSON.stringify({ ...key, client_email: undefined })],
    ['another project', JSON.stringify({ ...key, project_id: 'other' })],
  ])('refuses a key that is %s, without printing it', (_name, value) => {
    let message = '';
    try {
      loadEnv({ ...base, FIREBASE_SERVICE_ACCOUNT: value });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toMatch(/FIREBASE_SERVICE_ACCOUNT/);
    expect(message).not.toContain('PRIVATE-VALUE');
  });
});
