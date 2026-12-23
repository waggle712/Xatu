import { z } from 'zod';
import { consentDecisionSchema } from './privacy.ts';

export const languageSchema = z.enum(['ta', 'en']);
export type Language = z.infer<typeof languageSchema>;

export const userRoleSchema = z.enum(['buyer', 'seller', 'admin']);
export type UserRole = z.infer<typeof userRoleSchema>;

/** A single-use phone proof from POST /auth/otp/verify (opaque). */
export const phoneProofSchema = z.string().min(20).max(200);

/**
 * POST /auth/session: exchange a proof of the phone number for Xatu tokens. Exactly one of a
 * Firebase phone-auth ID token (SMS) or a WhatsApp phone proof.
 */
export const createSessionRequestSchema = z
  .object({
    firebaseIdToken: z.string().min(1).max(4096).optional(),
    phoneProof: phoneProofSchema.optional(),
    deviceName: z.string().max(100).optional(),
    language: languageSchema.optional(),
    /** Choices made on the consent screen before signing in (recorded in the same step). */
    consents: z.array(consentDecisionSchema).max(5).optional(),
  })
  .refine((b) => (b.firebaseIdToken === undefined) !== (b.phoneProof === undefined), {
    message: 'Send exactly one of firebaseIdToken and phoneProof',
    path: ['firebaseIdToken'],
  });
export type CreateSessionRequest = z.infer<typeof createSessionRequestSchema>;

/** An Indian mobile number already in E.164 (+91, then 6–9, then 9 more digits); no clean-up. */
export const e164IndianMobileSchema = z.string().regex(/^\+91[6-9]\d{9}$/, 'Indian mobile number');

/** WhatsApp login codes: how long a code lives, the gap before a new one, the tries allowed. */
export const OTP_CODE_TTL_SECONDS = 300;
export const OTP_RESEND_SECONDS = 30;
export const OTP_MAX_ATTEMPTS = 5;
/** How long a phone proof from POST /auth/otp/verify can be used (once). */
export const PHONE_PROOF_TTL_SECONDS = 600;

/** GET /auth/methods: which ways of sending the login code are on. SMS always is. */
export type AuthMethods = { whatsapp: boolean };

/** POST /auth/otp/start: send a login code on WhatsApp. */
export const otpStartRequestSchema = z.object({
  phone: e164IndianMobileSchema,
  /** The template language. Anything other than ta or en falls back to Tamil (the default). */
  language: languageSchema.optional().catch(undefined),
});
export type OtpStartRequest = z.infer<typeof otpStartRequestSchema>;

export type OtpStartResponse = {
  challengeId: string;
  expiresInSeconds: number;
  /** Seconds before a new code (or the SMS fallback) can be asked for. */
  resendInSeconds: number;
};

/** POST /auth/otp/verify: check the code; the answer is a single-use phone proof. */
export const otpVerifyRequestSchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/, '6 digits'),
});
export type OtpVerifyRequest = z.infer<typeof otpVerifyRequestSchema>;

/** Proves "this phone just entered a code": usable once, for PHONE_PROOF_TTL_SECONDS. */
export type OtpVerifyResponse = { phoneProof: string };

/** POST /auth/refresh and POST /auth/logout. */
export const refreshRequestSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const meSchema = z.object({
  id: z.string().uuid(),
  phone: z.string(),
  name: z.string().nullable(),
  language: languageSchema,
  roles: z.array(userRoleSchema),
  isSeller: z.boolean(),
  /** The terms or privacy policy changed (or were never accepted): show the consent screen. */
  consentRequired: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

/** Endings that turn "word.ending" into a web address people would type or tap. */
const WEB_ENDING =
  /\.(?:com|in|co|me|net|org|shop|store|app|io|link|site|online|xyz|info|biz|page|dev)(?![\p{L}\p{M}])/iu;

/**
 * A person's own name. Makers and buyers see it next to reviews, requests and chats, so it can't
 * carry a phone number, a link or hidden characters: letters of any script, spaces, dots,
 * apostrophes and hyphens only. Two things are tidied up instead of refused:
 * - "S.Meena" is kept as "S. Meena". With a space after every dot, no stored name can be read as
 *   a web address, whatever its letters are.
 * - The invisible joiners some Indian scripts need are kept only after a vowel sign or virama.
 */
export const personNameSchema = z
  .string()
  .overwrite((v) => v.replace(/(\p{M})?(?:\u200c|\u200d)+/gu, (m, mark) => (mark ? m : '')))
  .trim()
  .regex(/^\p{L}[\u200d\u200c\p{L}\p{M} .'’-]*$/u, 'Use letters only')
  .refine((v) => !WEB_ENDING.test(v.replace(/\u200c|\u200d/g, '')), 'No links')
  .overwrite((v) => v.replace(/\.(?=[^ .])/g, '. '))
  .min(2)
  .max(60);

/** PATCH /me: change my name or the language messages come in. */
export const updateMeRequestSchema = z
  .object({ name: personNameSchema.optional(), language: languageSchema.optional() })
  .refine((v) => v.name !== undefined || v.language !== undefined, 'Nothing to change');
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

export const authSessionSchema = z.object({
  accessToken: z.string(),
  /** ISO timestamp. */
  accessTokenExpiresAt: z.string(),
  refreshToken: z.string(),
  /** ISO timestamp. */
  refreshTokenExpiresAt: z.string(),
  user: meSchema,
  isNewUser: z.boolean(),
  /** This sign-in cancelled a scheduled account deletion: tell the person. */
  deletionCancelled: z.boolean().optional(),
});
export type AuthSession = z.infer<typeof authSessionSchema>;
