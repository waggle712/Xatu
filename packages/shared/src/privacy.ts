import { z } from 'zod';

// Prompt 21: consent, data export and account deletion.

/**
 * What a person can agree to. `terms` and `privacy` are needed to use the app; the rest are
 * optional, off until the person turns them on, and can be turned off as easily.
 */
export const consentPurposeSchema = z.enum([
  'terms',
  'privacy',
  'marketing_push',
  'whatsapp',
  'location',
]);
export type ConsentPurpose = z.infer<typeof consentPurposeSchema>;

export const REQUIRED_CONSENTS: readonly ConsentPurpose[] = ['terms', 'privacy'];
export const OPTIONAL_CONSENTS: readonly ConsentPurpose[] = [
  'marketing_push',
  'whatsapp',
  'location',
];

/**
 * Current versions of the legal texts (the date they were published). Changing `terms` or
 * `privacy` asks everyone to accept again. Optional purposes are described in the privacy
 * policy, so they carry its version.
 */
export const LEGAL_VERSIONS = { terms: '2026-12-14', privacy: '2026-12-14' } as const;
export type LegalDocument = keyof typeof LEGAL_VERSIONS;

export function consentVersion(purpose: ConsentPurpose): string {
  return purpose === 'terms' ? LEGAL_VERSIONS.terms : LEGAL_VERSIONS.privacy;
}

export const consentStateSchema = z.object({
  purpose: consentPurposeSchema,
  granted: z.boolean(),
  /** The version the person agreed to (null if never granted). */
  version: z.string().nullable(),
  /** ISO time of the last grant or withdrawal (null if never decided). */
  decidedAt: z.string().nullable(),
  /** Required and not granted for the current version. */
  needsAction: z.boolean(),
});
export type ConsentState = z.infer<typeof consentStateSchema>;

export const consentDecisionSchema = z.object({
  purpose: consentPurposeSchema,
  granted: z.boolean(),
  /** The version shown on screen; refused (409) if it is no longer current. */
  version: z.string().min(1).max(40),
});
export type ConsentDecision = z.infer<typeof consentDecisionSchema>;

export const consentDecisionsSchema = z.object({
  decisions: z.array(consentDecisionSchema).min(1).max(5),
});
export type ConsentDecisions = z.infer<typeof consentDecisionsSchema>;

/** Days between a deletion request and the wipe; signing in again in that time cancels it. */
export const DELETION_COOLING_OFF_DAYS = 30;

/** Something that must finish before an account can be deleted. */
export const deletionBlockerSchema = z.object({
  kind: z.enum([
    'open_orders',
    'open_shop_orders',
    'open_disputes',
    'refunds_in_progress',
    'payout_pending',
    'payouts_held',
    'staff_access',
    /** Gift in Trichy (prompt 28): a gift on its way to this person. */
    'gifts_on_the_way',
  ]),
  count: z.number().int().nonnegative(),
  /** For payout_pending: paise still to be paid out to the maker. */
  amountPaise: z.string().optional(),
});
export type DeletionBlocker = z.infer<typeof deletionBlockerSchema>;

export const deletionStatusSchema = z.object({
  /** Blockers right now; deletion can be requested only when this is empty. */
  blockers: z.array(deletionBlockerSchema),
  coolingOffDays: z.number().int(),
});
export type DeletionStatus = z.infer<typeof deletionStatusSchema>;

/** Exactly one: a recent Firebase SMS sign-in, or a WhatsApp phone proof, for the same number. */
export const deletionRequestSchema = z
  .object({
    /** A Firebase phone sign-in from the last few minutes, for the same number. */
    firebaseIdToken: z.string().min(10).max(5000).optional(),
    /** A single-use phone proof from POST /auth/otp/verify, for the same number. */
    phoneProof: z.string().min(20).max(200).optional(),
  })
  .refine((b) => (b.firebaseIdToken === undefined) !== (b.phoneProof === undefined), {
    message: 'Send exactly one of firebaseIdToken and phoneProof',
    path: ['firebaseIdToken'],
  });
export type DeletionRequest = z.infer<typeof deletionRequestSchema>;

export const deletionScheduledSchema = z.object({
  /** ISO time after which the data is wiped. */
  dueAt: z.string(),
});
export type DeletionScheduled = z.infer<typeof deletionScheduledSchema>;
