import { z } from 'zod';

// ───────────────────────────── Admin console (prompt 20) ─────────────────────────────

/** Every staff action that changes something carries a reason, kept in the audit log. */
export const staffReasonSchema = z
  .string()
  .trim()
  .min(8, 'Give a reason of at least 8 characters')
  .max(500);

/** Per open order when suspending a maker: let it complete, or cancel with a full refund. */
export const suspensionOrderActionSchema = z.enum(['complete', 'refund']);
export type SuspensionOrderAction = z.infer<typeof suspensionOrderActionSchema>;

export const suspendSellerSchema = z.object({
  reason: staffReasonSchema,
  /** Orders not listed get the default: cancel and refund in full. */
  orders: z
    .array(z.object({ orderId: z.string().uuid(), action: suspensionOrderActionSchema }))
    .max(500)
    .default([]),
});
export type SuspendSellerRequest = z.input<typeof suspendSellerSchema>;

export const reinstateSellerSchema = z.object({ reason: staffReasonSchema });

export const payoutHoldSchema = z.object({ held: z.boolean(), reason: staffReasonSchema });

export const SUSPENSION_OUTCOMES = [
  'expired',
  'refunded',
  'left_to_complete',
  'in_dispute',
  'already_closed',
  'failed',
] as const;
export type SuspensionOutcomeView = (typeof SUSPENSION_OUTCOMES)[number];
