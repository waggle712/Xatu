import { Platform } from 'react-native';
import { sendVerificationCode, WrongCodeError } from './phone-auth';

jest.mock('../../lib/config', () => ({
  ...jest.requireActual('../../lib/config'),
  AUTH_MODE: 'firebase',
  FIREBASE_TEST_NUMBERS_ONLY: false,
}));

type User = { phoneNumber: string; getIdToken: () => Promise<string> };
const mockAuth: { currentUser: User | null; settings: object } = {
  currentUser: null,
  settings: {},
};
const mockConfirm = jest.fn();
const mockSend = jest.fn();
const mockSignOut = jest.fn();
jest.mock('./firebase', () => ({
  loadFirebaseAuth: async () => ({
    getAuth: () => mockAuth,
    signInWithPhoneNumber: (...args: unknown[]) => mockSend(...args),
    signOut: (...args: unknown[]) => mockSignOut(...args),
  }),
}));

const PHONE = '+919876543210';
const user = (phoneNumber: string, token: string): User => ({
  phoneNumber,
  getIdToken: async () => token,
});
const failed = (code: string) => Object.assign(new Error(code), { code });
const originalOs = Platform.OS;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockAuth.currentUser = null;
  mockSend.mockResolvedValue({ confirm: mockConfirm });
  mockSignOut.mockImplementation(async () => {
    mockAuth.currentUser = null;
  });
  Platform.OS = 'android';
});
afterEach(() => {
  jest.useRealTimers();
  Platform.OS = originalOs;
});

/** Runs a confirm that may wait for Android, and returns its result or its error. */
async function settle<T>(promise: Promise<T>): Promise<T | Error> {
  const result = promise.catch((err: Error) => err);
  await jest.advanceTimersByTimeAsync(10_000);
  return result;
}

describe('SMS login code (Firebase)', () => {
  it('confirms a typed code', async () => {
    mockConfirm.mockResolvedValueOnce({ user: user(PHONE, 'token-1') });
    const pending = await sendVerificationCode(PHONE, 'sms', 'en');
    await expect(pending.confirm('123456')).resolves.toEqual({ firebaseIdToken: 'token-1' });
  });

  // Android can read the SMS by itself and sign in; the code is then used up.
  it.each(['auth/invalid-verification-code', 'auth/session-expired'])(
    'signs in when Android already used the code (%s)',
    async (code) => {
      const pending = await sendVerificationCode(PHONE, 'sms', 'en');
      mockAuth.currentUser = user(PHONE, 'token-auto');
      mockConfirm.mockRejectedValueOnce(failed(code));
      expect(await settle(pending.confirm('123456'))).toEqual({ firebaseIdToken: 'token-auto' });
    },
  );

  it('waits for Android when its sign-in finishes just after ours failed', async () => {
    const pending = await sendVerificationCode(PHONE, 'sms', 'en');
    mockConfirm.mockRejectedValueOnce(failed('auth/session-expired'));
    setTimeout(() => (mockAuth.currentUser = user(PHONE, 'token-late')), 800);
    expect(await settle(pending.confirm('123456'))).toEqual({ firebaseIdToken: 'token-late' });
  });

  it('still refuses a wrong code', async () => {
    const pending = await sendVerificationCode(PHONE, 'sms', 'en');
    mockConfirm.mockRejectedValueOnce(failed('auth/invalid-verification-code'));
    expect(await settle(pending.confirm('111111'))).toBeInstanceOf(WrongCodeError);
  });

  it('never accepts a sign-in for another number', async () => {
    const pending = await sendVerificationCode(PHONE, 'sms', 'en');
    mockAuth.currentUser = user('+919000000000', 'token-other');
    mockConfirm.mockRejectedValueOnce(failed('auth/invalid-verification-code'));
    expect(await settle(pending.confirm('111111'))).toBeInstanceOf(WrongCodeError);
  });

  it('never accepts a wrong code because of an old sign-in on this phone', async () => {
    mockAuth.currentUser = user(PHONE, 'token-old');
    const pending = await sendVerificationCode(PHONE, 'sms', 'en');
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockSignOut.mock.invocationCallOrder[0]).toBeLessThan(
      mockSend.mock.invocationCallOrder[0]!,
    );
    mockConfirm.mockRejectedValueOnce(failed('auth/invalid-verification-code'));
    expect(await settle(pending.confirm('111111'))).toBeInstanceOf(WrongCodeError);
  });

  it('sends no code when an old sign-in cannot be cleared', async () => {
    mockAuth.currentUser = user(PHONE, 'token-old');
    mockSignOut.mockRejectedValueOnce(failed('auth/internal-error'));
    await expect(sendVerificationCode(PHONE, 'sms', 'en')).rejects.toThrow('auth/internal-error');
    expect(mockSend).not.toHaveBeenCalled();
  });
});
