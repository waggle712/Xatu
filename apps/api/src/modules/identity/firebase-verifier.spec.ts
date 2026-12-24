import { vi } from 'vitest';
import {
  DevFirebaseVerifier,
  FirebaseAdminVerifier,
  InvalidFirebaseTokenError,
} from './firebase-verifier.js';
import { loadEnv } from '../../config/env.js';

describe('FirebaseAdminVerifier', () => {
  it('rejects a token that is not a Firebase ID token', async () => {
    await expect(new FirebaseAdminVerifier().verify('not-a-token')).rejects.toBeInstanceOf(
      InvalidFirebaseTokenError,
    );
  });
});

describe('FirebaseAdminVerifier errors', () => {
  const failWith = (code: string) => {
    const verifier = new FirebaseAdminVerifier();
    const err = Object.assign(new Error('x'), { code });
    vi.spyOn(verifier as unknown as { auth(): unknown }, 'auth').mockReturnValue({
      verifyIdToken: vi.fn().mockRejectedValue(err),
    });
    return { verifier, err };
  };

  it.each([
    'auth/argument-error',
    'auth/id-token-expired',
    'auth/id-token-revoked',
    'auth/user-disabled',
    'auth/user-not-found',
  ])('%s is a rejected sign-in', async (code) => {
    await expect(failWith(code).verifier.verify('t')).rejects.toBeInstanceOf(
      InvalidFirebaseTokenError,
    );
  });

  it.each(['app/invalid-credential', 'auth/insufficient-permission', 'auth/internal-error'])(
    '%s is our fault: never shown as a wrong code, and never lets anyone in',
    async (code) => {
      const { verifier, err } = failWith(code);
      await expect(verifier.verify('t')).rejects.toBe(err);
    },
  );
});

describe('DevFirebaseVerifier', () => {
  const dev = new DevFirebaseVerifier();

  it('accepts an Indian mobile number with the fixed dev code', async () => {
    await expect(dev.verify('dev|+919876543210|123456')).resolves.toEqual({
      firebaseUid: 'dev-+919876543210',
      phone: '+919876543210',
      authTime: expect.any(Date),
    });
  });

  it('deletes only real Firebase users (development users live in this database)', async () => {
    const real = {
      deleteUser: vi.fn().mockResolvedValue(undefined),
    } as unknown as FirebaseAdminVerifier;
    const withReal = new DevFirebaseVerifier(real);
    await withReal.deleteUser('dev-+919876543210');
    expect(real.deleteUser).not.toHaveBeenCalled();
    await withReal.deleteUser('uid-1');
    expect(real.deleteUser).toHaveBeenCalledWith('uid-1');
  });

  it.each([
    'dev|+919876543210|000000',
    'dev|+15551234567|123456',
    'dev|9876543210|123456',
    'ok|x|y',
  ])('rejects %s', async (token) => {
    await expect(dev.verify(token)).rejects.toBeInstanceOf(InvalidFirebaseTokenError);
  });

  it('passes real Firebase ID tokens to the real verifier (Firebase test numbers on a laptop)', async () => {
    const identity = { firebaseUid: 'uid-1', phone: '+919000000099' };
    const real = {
      verify: vi.fn().mockResolvedValue(identity),
    } as unknown as FirebaseAdminVerifier;
    const withReal = new DevFirebaseVerifier(real);
    await expect(withReal.verify('eyJhbGciOi.real.token')).resolves.toEqual(identity);
    expect(real.verify).toHaveBeenCalledWith('eyJhbGciOi.real.token');
    await withReal.verify('dev|+919876543210|123456');
    expect(real.verify).toHaveBeenCalledTimes(1);
  });
});

describe('AUTH_DEV_BYPASS', () => {
  const base = {
    DATABASE_URL: 'postgresql://x:y@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    FIREBASE_PROJECT_ID: 'p',
    JWT_SECRET: 'x'.repeat(32),
  };

  const r2 = {
    MEDIA_STORAGE: 'r2',
    R2_ACCOUNT_ID: 'acc',
    R2_ACCESS_KEY_ID: 'key',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_BUCKET: 'bucket',
    MEDIA_PUBLIC_BASE_URL: 'https://img.example.in',
    PICKUP_CODE_SECRET: 'p'.repeat(48),
    ALLOW_FAKE_KYC: 'true',
    STAFF_MFA_KEY: Buffer.alloc(32, 7).toString('base64'),
    OTP_CODE_SECRET: 'o'.repeat(48),
  };

  it('can never be enabled in production', () => {
    expect(() =>
      loadEnv({ ...base, ...r2, NODE_ENV: 'production', AUTH_DEV_BYPASS: 'true' }),
    ).toThrow(/never be enabled in production/);
  });

  it('production cannot use local media storage, and R2 needs its settings', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /MEDIA_STORAGE=local is for development only/,
    );
    expect(() => loadEnv({ ...base, MEDIA_STORAGE: 'r2' })).toThrow(
      /MEDIA_STORAGE=r2 needs R2_ACCOUNT_ID/,
    );
    expect(loadEnv({ ...base, ...r2, NODE_ENV: 'production' }).MEDIA_STORAGE).toBe('r2');
  });

  it('production needs its own pickup-code secret (never derived from JWT_SECRET)', () => {
    const { PICKUP_CODE_SECRET: _omit, ...withoutSecret } = r2;
    expect(() => loadEnv({ ...base, ...withoutSecret, NODE_ENV: 'production' })).toThrow(
      /PICKUP_CODE_SECRET is required in production/,
    );
    expect(() => loadEnv({ ...base, PICKUP_CODE_SECRET: 'short' })).toThrow(/PICKUP_CODE_SECRET/);
  });

  it('production refuses the fake KYC verifier unless staging allows it explicitly', () => {
    const { ALLOW_FAKE_KYC: _omit, ...withoutAllow } = r2;
    expect(() => loadEnv({ ...base, ...withoutAllow, NODE_ENV: 'production' })).toThrow(
      /fake KYC verification provider/,
    );
    expect(loadEnv({ ...base, ...r2, NODE_ENV: 'production' }).ALLOW_FAKE_KYC).toBe(true);
  });

  it('production needs a 32-byte staff MFA key', () => {
    const { STAFF_MFA_KEY: _omit, ...withoutKey } = r2;
    expect(() => loadEnv({ ...base, ...withoutKey, NODE_ENV: 'production' })).toThrow(
      /STAFF_MFA_KEY is required in production/,
    );
    expect(() => loadEnv({ ...base, STAFF_MFA_KEY: 'c2hvcnQ=' })).toThrow(/32 bytes/);
  });

  it('defaults to off', () => {
    expect(loadEnv(base).AUTH_DEV_BYPASS).toBe(false);
  });
});
