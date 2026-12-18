import type { TFunction } from 'i18next';
import { APP_NAME } from '@xatu/config/brand';
import { ApiRequestError, NetworkError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { CodeExpiredError, WrongCodeError } from './phone-auth';

/** Maps any login error to a short, translated message. */
export function loginErrorMessage(err: unknown, t: TFunction): string {
  if (err instanceof NetworkError) return t('errors.network', { app: APP_NAME });
  if (err instanceof WrongCodeError) {
    return err.attemptsLeft === undefined
      ? t('errors.wrongCode')
      : t('login.verify.wrongCodeLeft', { count: err.attemptsLeft });
  }
  if (err instanceof CodeExpiredError) return t('login.verify.expired');
  if (err instanceof ApiRequestError) {
    if (err.code === 'invalid_firebase_token') return t('errors.wrongCode');
    if (err.code === 'rate_limited') return t('errors.tooMany');
    if (err.code === 'otp_rate_limited' || err.code === 'otp_too_many_attempts') {
      const seconds = (err.details as { retryAfterSeconds?: number } | undefined)
        ?.retryAfterSeconds;
      if (seconds) {
        return t('login.verify.tooManyMinutes', { minutes: Math.max(1, Math.ceil(seconds / 60)) });
      }
    }
    if (err.code.startsWith('otp_') || err.code === 'invalid_phone_proof') {
      return errorMessage(err, t);
    }
    return err.message;
  }
  const code = (err as { code?: string } | null)?.code;
  if (code === 'auth/too-many-requests') return t('errors.tooMany');
  if (code === 'auth/network-request-failed') return t('errors.network', { app: APP_NAME });
  return t('errors.generic');
}
