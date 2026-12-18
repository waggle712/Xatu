import { ApiRequestError } from '../../lib/api';
import {
  CodeExpiredError,
  sendVerificationCode,
  WhatsAppUnavailableError,
  WrongCodeError,
} from './phone-auth';

const mockApi = jest.fn();
jest.mock('../../lib/api', () => ({
  ...jest.requireActual('../../lib/api'),
  apiRequest: (...args: unknown[]) => mockApi(...args),
}));

beforeEach(() => mockApi.mockReset());

describe('WhatsApp login code', () => {
  it('starts, then confirms with the challenge and returns a phone proof', async () => {
    mockApi
      .mockResolvedValueOnce({ challengeId: 'c1', expiresInSeconds: 300, resendInSeconds: 30 })
      .mockResolvedValueOnce({ phoneProof: 'proof-1' });
    const pending = await sendVerificationCode('+919876543210', 'whatsapp', 'ta');
    expect(mockApi).toHaveBeenNthCalledWith(1, '/auth/otp/start', {
      method: 'POST',
      body: { phone: '+919876543210', language: 'ta' },
      auth: false,
    });
    expect(pending.channel).toBe('whatsapp');
    expect(pending.resendInSeconds).toBe(30);
    await expect(pending.confirm('123456')).resolves.toEqual({ phoneProof: 'proof-1' });
    expect(mockApi).toHaveBeenNthCalledWith(2, '/auth/otp/verify', {
      method: 'POST',
      body: { challengeId: 'c1', code: '123456' },
      auth: false,
    });
  });

  it('maps 503 otp_unavailable to WhatsAppUnavailableError', async () => {
    mockApi.mockRejectedValueOnce(new ApiRequestError(503, 'otp_unavailable', 'off'));
    await expect(sendVerificationCode('+919876543210', 'whatsapp', 'en')).rejects.toBeInstanceOf(
      WhatsAppUnavailableError,
    );
  });

  it('maps a wrong code to WrongCodeError with the tries left', async () => {
    mockApi
      .mockResolvedValueOnce({ challengeId: 'c1', expiresInSeconds: 300, resendInSeconds: 30 })
      .mockRejectedValueOnce(
        new ApiRequestError(400, 'otp_wrong_code', 'wrong', { attemptsLeft: 4 }),
      );
    const pending = await sendVerificationCode('+919876543210', 'whatsapp', 'en');
    await expect(pending.confirm('111111')).rejects.toMatchObject({
      name: 'WrongCodeError',
      attemptsLeft: 4,
    });
    expect(WrongCodeError).toBeDefined();
  });

  it('maps otp_expired to CodeExpiredError', async () => {
    mockApi
      .mockResolvedValueOnce({ challengeId: 'c1', expiresInSeconds: 300, resendInSeconds: 30 })
      .mockRejectedValueOnce(new ApiRequestError(410, 'otp_expired', 'gone'));
    const pending = await sendVerificationCode('+919876543210', 'whatsapp', 'en');
    await expect(pending.confirm('111111')).rejects.toBeInstanceOf(CodeExpiredError);
  });
});

describe('SMS (dev mode)', () => {
  it('still returns a dev firebase token credential', async () => {
    const pending = await sendVerificationCode('+919876543210', 'sms', 'en');
    expect(pending.channel).toBe('sms');
    await expect(pending.confirm('123456')).resolves.toEqual({
      firebaseIdToken: 'dev|+919876543210|123456',
    });
  });
});
