import type { Language } from '@xatu/shared';
import { track } from '../../lib/analytics';
import {
  type OtpChannel,
  type PendingVerification,
  sendVerificationCode,
  WhatsAppUnavailableError,
} from './phone-auth';

export interface SentCode {
  verification: PendingVerification;
  /** True when WhatsApp was asked for but wasn't available, so the code came by SMS. */
  fellBack: boolean;
}

/**
 * Sends a login code on `channel`. If WhatsApp can't be used (off, rate limited) the SMS goes
 * instead. `userChoice` marks an SMS the person asked for themselves (for analytics).
 */
export async function sendCode(
  phone: string,
  channel: OtpChannel,
  language: Language,
  opts: { userChoice?: boolean } = {},
): Promise<SentCode> {
  if (channel === 'sms' && opts.userChoice) track('otp_sms_fallback', { reason: 'user_choice' });
  try {
    return { verification: await sendVerificationCode(phone, channel, language), fellBack: false };
  } catch (err) {
    if (!(err instanceof WhatsAppUnavailableError)) throw err;
    track('otp_sms_fallback', { reason: 'whatsapp_unavailable' });
    return {
      verification: await sendVerificationCode(phone, 'sms', language),
      fellBack: true,
    };
  }
}
