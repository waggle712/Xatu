import { z } from 'zod';

// ───────────────────────────── Seller KYC ─────────────────────────────

/** not_started → submitted → in_review → approved / rejected; approved → expired (FSSAI lapsed). */
export const KYC_STATUSES = [
  'not_started',
  'submitted',
  'in_review',
  'approved',
  'rejected',
  'expired',
] as const;
export const kycStatusSchema = z.enum(KYC_STATUSES);
export type KycStatus = z.infer<typeof kycStatusSchema>;

export type KycActor = 'seller' | 'staff' | 'system';
const KYC_T: Partial<Record<KycStatus, Partial<Record<KycStatus, KycActor[]>>>> = {
  not_started: { submitted: ['seller'] },
  submitted: { in_review: ['staff'], submitted: ['seller'] },
  in_review: { approved: ['staff'], rejected: ['staff'] },
  rejected: { submitted: ['seller'] },
  approved: { expired: ['system'], submitted: ['seller'] },
  expired: { submitted: ['seller'] },
};
export function canTransitionKyc(from: KycStatus, to: KycStatus, actor: KycActor): boolean {
  return KYC_T[from]?.[to]?.includes(actor) ?? false;
}

/** Indian PAN: 5 letters, 4 digits, 1 letter. Only its last 4 characters are ever stored. */
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
/** IFSC: 4 letters, a zero, 6 letters or digits. */
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
/** FSSAI licence / registration: 14 digits. */
export const FSSAI_REGEX = /^\d{14}$/;

export const submitKycSchema = z.strictObject({
  legalName: z.string().trim().min(3).max(100),
  /** PAN and bank account: asked for only when payouts are possible (`payoutDetailsRequired`). */
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(PAN_REGEX, 'Enter a valid PAN, like ABCDE1234F')
    .optional(),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^\d{9,18}$/, 'Enter the account number (9 to 18 digits)')
    .optional(),
  ifsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(IFSC_REGEX, 'Enter a valid IFSC, like SBIN0001234')
    .optional(),
  /** Required for food makers (their category says so). */
  fssaiNumber: z.string().trim().regex(FSSAI_REGEX, 'Enter the 14-digit FSSAI number').optional(),
  fssaiValidUntil: z.iso.date().optional(),
});
export type SubmitKyc = z.infer<typeof submitKycSchema>;

/** What a maker (and staff) see. Never the full PAN or account number: they are not stored. */
export const kycViewSchema = z.object({
  status: kycStatusSchema,
  legalName: z.string().nullable(),
  panLast4: z.string().nullable(),
  panVerified: z.boolean(),
  bankLast4: z.string().nullable(),
  bankIfsc: z.string().nullable(),
  fssaiRequired: z.boolean(),
  /** False while the server takes no payments: PAN and bank account are neither asked nor kept. */
  payoutDetailsRequired: z.boolean(),
  fssaiNumber: z.string().nullable(),
  fssaiValidUntil: z.string().nullable(),
  rejectionReason: z.string().nullable(),
  /** With `rejected`: refused, not just sent back to correct. Missing from an older server. */
  refused: z.boolean().optional(),
  submittedAt: z.string().nullable(),
  reviewedAt: z.string().nullable(),
});
export type KycView = z.infer<typeof kycViewSchema>;

export const kycDecisionSchema = z.discriminatedUnion('decision', [
  z.strictObject({ decision: z.literal('approve'), note: z.string().trim().min(3).max(500) }),
  /** Sent back: the maker corrects something and sends it again. */
  z.strictObject({
    decision: z.literal('reject'),
    reason: z.string().trim().min(5).max(500),
  }),
  /** Not accepted. The maker is told so, and may still send new details. */
  z.strictObject({
    decision: z.literal('refuse'),
    reason: z.string().trim().min(5).max(500),
  }),
]);

// ───────────────────────────── Reviews ─────────────────────────────

/** Reviews only from completed orders, within this many days of completion. */
export const REVIEW_WINDOW_DAYS = 30;
export const MAX_REVIEW_PHOTOS = 3;

export const createReviewSchema = z.strictObject({
  orderItemId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(1000).optional(),
  photoMediaIds: z.array(z.string().uuid()).max(MAX_REVIEW_PHOTOS).default([]),
});
export const replyReviewSchema = z.strictObject({ body: z.string().trim().min(1).max(500) });

export const reviewViewSchema = z.object({
  id: z.string().uuid(),
  rating: z.number().int(),
  body: z.string().nullable(),
  photos: z.array(z.object({ url: z.string(), width: z.number(), height: z.number() })),
  /** First name only (privacy); null if unknown or the account was deleted. */
  buyerName: z.string().nullable(),
  productTitle: z.string(),
  reply: z.object({ body: z.string(), at: z.string() }).nullable(),
  createdAt: z.string(),
  /** Only in the reviewer's own list (me/reviews), so the app knows which items are done. */
  orderItemId: z.string().uuid().optional(),
});
export type ReviewView = z.infer<typeof reviewViewSchema>;

export const ratingSummarySchema = z.object({
  average: z.number().nullable(),
  count: z.number().int(),
});
export type RatingSummary = z.infer<typeof ratingSummarySchema>;

// ───────────────────────────── Disputes ─────────────────────────────

/** A buyer may open a dispute within this long after the order was completed (= the payout hold). */
export const DISPUTE_WINDOW_HOURS = 48;
/** The maker has this long to respond before ops decides without them. */
export const DISPUTE_SELLER_RESPONSE_HOURS = 48;

export const DISPUTE_REASONS = [
  'not_as_described',
  'damaged',
  'missing_items',
  'not_received',
  'quality',
  'other',
] as const;
export const DISPUTE_STATUSES = [
  'awaiting_seller',
  'under_review',
  'resolved_refund',
  'resolved_no_refund',
  'withdrawn',
] as const;
export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const openDisputeSchema = z.strictObject({
  reason: z.enum(DISPUTE_REASONS),
  description: z.string().trim().min(10).max(1000),
  evidenceMediaIds: z.array(z.string().uuid()).max(5).default([]),
});
export const respondDisputeSchema = z.strictObject({
  response: z.string().trim().min(10).max(1000),
  evidenceMediaIds: z.array(z.string().uuid()).max(5).default([]),
});
export const decideDisputeSchema = z.discriminatedUnion('decision', [
  z.strictObject({
    decision: z.literal('refund'),
    amountPaise: z.number().int().positive(),
    reason: z.string().trim().min(5).max(500),
  }),
  z.strictObject({ decision: z.literal('no_refund'), reason: z.string().trim().min(5).max(500) }),
]);

export const disputeViewSchema = z.object({
  id: z.string().uuid(),
  orderId: z.string().uuid(),
  status: z.enum(DISPUTE_STATUSES),
  reason: z.enum(DISPUTE_REASONS),
  description: z.string(),
  evidence: z.array(z.object({ url: z.string(), width: z.number(), height: z.number() })),
  sellerResponse: z.string().nullable(),
  sellerEvidence: z.array(z.object({ url: z.string(), width: z.number(), height: z.number() })),
  respondBy: z.string(),
  decision: z.string().nullable(),
  refundPaise: z.number().int().nullable(),
  createdAt: z.string(),
});
export type DisputeView = z.infer<typeof disputeViewSchema>;

// ───────────────────────────── Grievances ─────────────────────────────

/** Consumer Protection (E-Commerce) Rules 2020: acknowledge within 48 hours, resolve within a month. */
export const GRIEVANCE_ACK_HOURS = 48;
export const GRIEVANCE_RESOLVE_DAYS = 30;

export const GRIEVANCE_CATEGORIES = [
  'order',
  'payment_refund',
  'seller',
  'account_privacy',
  'content',
  'other',
] as const;

export const createGrievanceSchema = z.strictObject({
  category: z.enum(GRIEVANCE_CATEGORIES),
  description: z.string().trim().min(20).max(2000),
  orderId: z.string().uuid().optional(),
});
export const grievanceViewSchema = z.object({
  id: z.string().uuid(),
  ticket: z.string(),
  category: z.enum(GRIEVANCE_CATEGORIES),
  description: z.string(),
  status: z.enum(['open', 'acknowledged', 'resolved']),
  acknowledgeBy: z.string(),
  resolveBy: z.string(),
  acknowledgedAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  resolution: z.string().nullable(),
  createdAt: z.string(),
});
export type GrievanceView = z.infer<typeof grievanceViewSchema>;

export const grievanceOfficerSchema = z.object({
  name: z.string(),
  designation: z.string(),
  email: z.string(),
  phone: z.string(),
  address: z.string(),
  /** False while the owner hasn't given the real details yet (placeholders shown). */
  configured: z.boolean(),
});
export type GrievanceOfficer = z.infer<typeof grievanceOfficerSchema>;

export const resolveReportSchema = z.strictObject({
  status: z.enum(['actioned', 'dismissed']),
  resolution: z.string().trim().min(5).max(500),
  /** For product, review, reel and comment reports: hide the content (held) when actioned. */
  holdContent: z.boolean().default(false),
});

export const reportQueueItemSchema = z.object({
  id: z.string().uuid(),
  targetType: z.enum([
    'user',
    'seller',
    'product',
    'review',
    'conversation',
    'reel',
    'reel_comment',
  ]),
  targetId: z.string().uuid(),
  reason: z.string(),
  details: z.string().nullable(),
  status: z.enum(['open', 'reviewing', 'actioned', 'dismissed']),
  resolution: z.string().nullable(),
  /** Open reports on the same target (a signal for the queue's order). */
  openOnTarget: z.number().int(),
  createdAt: z.string(),
});
export type ReportQueueItem = z.infer<typeof reportQueueItemSchema>;

export const acknowledgeGrievanceSchema = z.strictObject({
  note: z.string().trim().min(3).max(500),
});
export const resolveGrievanceSchema = z.strictObject({
  resolution: z.string().trim().min(10).max(2000),
});

export const kycQueueItemSchema = kycViewSchema.extend({
  sellerId: z.string().uuid(),
  shop: z.object({ handle: z.string(), businessName: z.string(), city: z.string().nullable() }),
});
export type KycQueueItem = z.infer<typeof kycQueueItemSchema>;
