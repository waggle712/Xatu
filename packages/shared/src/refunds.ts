import { z } from 'zod';

// ───────────────────────────── Staff (the admin console builds on this in prompt 20) ─────────

export const STAFF_ROLES = ['support', 'ops', 'finance', 'admin', 'super_admin'] as const;
export const staffRoleSchema = z.enum(STAFF_ROLES);
export type StaffRole = z.infer<typeof staffRoleSchema>;

/**
 * The most a staff member may refund on one order by their own decision, in paise, counted over
 * every refund on that order (so splitting a big refund into small ones doesn't get round it).
 * Above it the refund waits for finance or admin. `null` = no limit.
 * Support ₹2,000 (prompt 18). Ops ₹5,000 is a suggestion until the owner confirms.
 */
export const REFUND_LIMIT_PAISE: Record<StaffRole, bigint | null> = {
  support: 200_000n,
  ops: 500_000n,
  finance: null,
  admin: null,
  super_admin: null,
};

/** Who may approve or reject a refund that waits above someone's limit. */
export const REFUND_APPROVERS: readonly StaffRole[] = ['finance', 'admin', 'super_admin'];

/**
 * Whether this refund is within the requester's own limit. `alreadyPaise` is every refund on
 * the order that isn't rejected or failed (any requester), so the limit is per order.
 */
export function withinRefundLimit(
  role: StaffRole,
  alreadyPaise: bigint,
  amountPaise: bigint,
): boolean {
  const limit = REFUND_LIMIT_PAISE[role];
  return limit === null || alreadyPaise + amountPaise <= limit;
}

// ───────────────────────────── Refunds ─────────────────────────────

/**
 * Why a refund exists. It decides the ledger: an order-cancelled refund is covered by the
 * order's whole-order reversal, a never-placed refund had no seller payable at all, and a staff
 * refund reverses exactly its own amount.
 */
export const REFUND_KINDS = ['order_cancelled', 'never_placed', 'staff'] as const;
export type RefundKind = (typeof REFUND_KINDS)[number];

/** Orders staff may refund (after handover). Cancels before handover go through the cancel flows. */
export const STAFF_REFUNDABLE_ORDER_STATUSES = [
  'completed',
  'in_dispute',
  'partially_refunded',
] as const;

export const createRefundSchema = z.strictObject({
  amountPaise: z.number().int().positive(),
  reason: z.string().trim().min(5).max(500),
});
export const decideRefundSchema = z.strictObject({
  reason: z.string().trim().min(5).max(500),
});

export const refundViewSchema = z.object({
  id: z.string().uuid(),
  orderId: z.string().uuid(),
  amountPaise: z.number().int(),
  kind: z.enum(REFUND_KINDS),
  status: z.enum(['requested', 'approved', 'processing', 'completed', 'rejected', 'failed']),
  reason: z.string(),
  requestedById: z.string().uuid().nullable(),
  approvedById: z.string().uuid().nullable(),
  createdAt: z.string(),
});
export type RefundView = z.infer<typeof refundViewSchema>;

/** A refund Razorpay refused, for staff: the money hasn't gone back yet. */
export type WaitingRefund = Pick<
  RefundView,
  'id' | 'orderId' | 'amountPaise' | 'kind' | 'status'
> & {
  orderCode: string;
  attempts: number;
  /** Razorpay's own words, e.g. a balance below the refund. */
  failureReason: string | null;
  /** When it is tried again by itself; null = never, a person has to act. */
  nextTryAt: string | null;
  createdAt: string;
};

export const sellerCancelSchema = z.strictObject({
  reason: z.enum(['out_of_stock', 'cannot_make_in_time', 'shop_closed', 'damaged', 'other']),
});
