import type { Language, OtpStartResponse, OtpVerifyResponse } from '@xatu/shared';
import { Platform } from 'react-native';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { AUTH_MODE, FIREBASE_TEST_NUMBERS_ONLY } from '../../lib/config';
import { loadFirebaseAuth } from './firebase';

/** What proves the phone number: a Firebase ID token (SMS) or a WhatsApp phone proof. */
export type PhoneCredential = { firebaseIdToken: string } | { phoneProof: string };

export type OtpChannel = 'whatsapp' | 'sms';

/** A code was sent; confirm() returns the credential for POST /auth/session (or deletion). */
export interface PendingVerification {
  channel: OtpChannel;
  /** Seconds before a new code (or the other channel) can be asked for. */
  resendInSeconds: number;
  confirm(code: string): Promise<PhoneCredential>;
}

export class WrongCodeError extends Error {
  constructor(
    message?: string,
    readonly attemptsLeft?: number,
  ) {
    super(message);
    this.name = 'WrongCodeError';
  }
}
export class CodeExpiredError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'CodeExpiredError';
  }
}
export class WhatsAppUnavailableError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'WhatsAppUnavailableError';
  }
}

const SMS_RESEND_SECONDS = 30;
/** Starting a code can fail these ways and SMS is the answer: off, or limited (per phone or IP). */
const UNAVAILABLE_ON_START = ['otp_unavailable', 'otp_rate_limited', 'rate_limited'];
/** A phone proof lives 10 minutes on the server; reuse ours for 9 so it can't expire mid-request. */
const PROOF_REUSE_MS = 9 * 60_000;
/** How long to wait for Android's own sign-in (see androidSignedIn) before calling a code wrong. */
const ANDROID_SIGN_IN_WAIT_MS = 2_000;

async function sendWhatsApp(phone: string, language: Language): Promise<PendingVerification> {
  let started: OtpStartResponse;
  try {
    started = await apiRequest<OtpStartResponse>('/auth/otp/start', {
      method: 'POST',
      body: { phone, language },
      auth: false,
    });
  } catch (err) {
    if (err instanceof ApiRequestError && UNAVAILABLE_ON_START.includes(err.code)) {
      throw new WhatsAppUnavailableError(err.message);
    }
    throw err;
  }
  let proof: { value: string; at: number } | null = null;
  return {
    channel: 'whatsapp',
    resendInSeconds: started.resendInSeconds,
    confirm: async (code) => {
      // A verified code can't be checked twice, so keep its proof for a retry of sign-in.
      if (proof && Date.now() - proof.at < PROOF_REUSE_MS) return { phoneProof: proof.value };
      try {
        const { phoneProof } = await apiRequest<OtpVerifyResponse>('/auth/otp/verify', {
          method: 'POST',
          body: { challengeId: started.challengeId, code },
          auth: false,
        });
        proof = { value: phoneProof, at: Date.now() };
        return { phoneProof };
      } catch (err) {
        if (err instanceof ApiRequestError) {
          if (err.code === 'otp_wrong_code') {
            const left = (err.details as { attemptsLeft?: number } | undefined)?.attemptsLeft;
            throw new WrongCodeError(err.message, left);
          }
          if (err.code === 'otp_expired') throw new CodeExpiredError(err.message);
        }
        throw err;
      }
    },
  };
}

/**
 * Android can read the SMS by itself and sign in to Firebase before the person has typed the code.
 * That uses the code up, so typing it fails although the number is proven. The proof is then the
 * signed-in Firebase user with this number; sendVerificationCode cleared any earlier one.
 */
async function androidSignedIn(phoneE164: string) {
  if (Platform.OS !== 'android') return null;
  const auth = (await loadFirebaseAuth()).getAuth();
  for (let waited = 0; ; waited += 200) {
    const user = auth.currentUser;
    if (user?.phoneNumber === phoneE164) return user;
    if (waited >= ANDROID_SIGN_IN_WAIT_MS) return null;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/**
 * Starts phone verification. With Firebase configured this sends a real SMS (or uses a
 * Firebase test number). In development mode no SMS is sent and the API's AUTH_DEV_BYPASS
 * accepts code 123456.
 */
export async function sendVerificationCode(
  phoneE164: string,
  channel: OtpChannel = 'sms',
  language: Language = 'ta',
): Promise<PendingVerification> {
  if (channel === 'whatsapp') return sendWhatsApp(phoneE164, language);
  if (AUTH_MODE === 'dev') {
    return {
      channel: 'sms',
      resendInSeconds: SMS_RESEND_SECONDS,
      confirm: async (code) => ({ firebaseIdToken: `dev|${phoneE164}|${code}` }),
    };
  }

  const { getAuth, signInWithPhoneNumber, signOut } = await loadFirebaseAuth();
  const auth = getAuth();
  if (FIREBASE_TEST_NUMBERS_ONLY) auth.settings.appVerificationDisabledForTesting = true;
  // From here on a signed-in user can only come from this code. If an old one can't be cleared,
  // send nothing: it would make any code look right.
  if (auth.currentUser) await signOut(auth);
  const confirmation = await signInWithPhoneNumber(auth, phoneE164);
  return {
    channel: 'sms',
    resendInSeconds: SMS_RESEND_SECONDS,
    confirm: async (code) => {
      try {
        const credential = await confirmation.confirm(code);
        const user = credential?.user ?? getAuth().currentUser;
        if (!user) throw new WrongCodeError('No Firebase user after confirming code');
        return { firebaseIdToken: await user.getIdToken() };
      } catch (err) {
        const code_ = (err as { code?: string }).code;
        if (code_ === 'auth/invalid-verification-code' || code_ === 'auth/session-expired') {
          const user = await androidSignedIn(phoneE164);
          if (user) return { firebaseIdToken: await user.getIdToken() };
          throw new WrongCodeError(code_);
        }
        throw err;
      }
    },
  };
}

/** Signs out of Firebase too, so the next login asks for a fresh code. */
export async function signOutOfFirebase(): Promise<void> {
  if (AUTH_MODE === 'dev') return;
  const { getAuth, signOut } = await loadFirebaseAuth();
  await signOut(getAuth()).catch(() => undefined);
}
