import { z } from 'zod';
import { STAFF_ROLES, type StaffRole } from './refunds.ts';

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

/** Retry for a suspended maker's open orders: only those listed, each with its action. */
export const closeOrdersSchema = z.object({
  reason: staffReasonSchema,
  orders: z
    .array(z.object({ orderId: z.string().uuid(), action: suspensionOrderActionSchema }))
    .min(1)
    .max(500),
});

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

// ───────────────────────────── Commission changes ─────────────────────────────

/** Highest commission staff may set: 50%. The database enforces the same limit. */
export const MAX_COMMISSION_BPS = 5000;

/** One admin proposes; a different admin approves (enforced in the API and the database). */
export const proposeCommissionSchema = z.object({
  name: z.string().trim().min(3).max(120),
  /** null = the default rule for every category without its own. */
  categoryId: z.string().uuid().nullable(),
  rateBps: z.number().int().min(0).max(MAX_COMMISSION_BPS),
  /** When it takes effect; never in the past (approval later than this starts it at approval). */
  validFrom: z.coerce.date(),
  reason: staffReasonSchema,
});
export type ProposeCommissionRequest = z.input<typeof proposeCommissionSchema>;

export const decideCommissionSchema = z.object({ reason: staffReasonSchema });

/** How a mismatch with Razorpay was dealt with. */
export const resolveReconciliationSchema = z.strictObject({ reason: staffReasonSchema });

// ───────────────────────────── Role matrix ─────────────────────────────

const ALL = STAFF_ROLES;
const TRUST = ['support', 'ops', 'admin', 'super_admin'] as const;
const OPS = ['ops', 'admin', 'super_admin'] as const;
const MONEY = ['finance', 'admin', 'super_admin'] as const;
const ADMINS = ['admin', 'super_admin'] as const;

/**
 * Every staff route and the roles allowed on it (prompt 20). The API's route-inventory test
 * fails if a staff route is missing here, or if any role outside its list gets through.
 */
export const ADMIN_ROUTE_ROLES = {
  'GET /admin/me': ALL,
  'POST /admin/auth/logout': ALL,
  // Dashboard, menu badges and search (each part is left out for roles that may not see it)
  'GET /admin/overview': ALL,
  'GET /admin/counts': ALL,
  'GET /admin/search': ALL,
  // Lists for the console
  'GET /admin/users': TRUST,
  'GET /admin/users/:id': TRUST,
  'GET /admin/sellers': ALL,
  'GET /admin/sellers/:id': ALL,
  'GET /admin/orders': ALL,
  'GET /admin/orders/:id': ALL,
  'GET /admin/products': TRUST,
  'GET /admin/products/:id': TRUST,
  'GET /admin/settlements': MONEY,
  'GET /admin/settlements/:id': MONEY,
  'GET /admin/reconciliation': MONEY,
  'GET /admin/reconciliation/summary': MONEY,
  'GET /admin/reconciliation/items': MONEY,
  'POST /admin/reconciliation/:id/resolve': MONEY,
  'GET /admin/staff': ADMINS,
  'GET /admin/audit': ADMINS,
  // Sellers
  'GET /admin/sellers/:id/open-orders': ALL,
  'POST /admin/sellers/:id/suspend': ADMINS,
  'POST /admin/sellers/:id/close-orders': ADMINS,
  'POST /admin/sellers/:id/reinstate': ADMINS,
  'POST /admin/sellers/:id/payout-hold': ADMINS,
  // KYC, reports, grievances (prompt 19)
  'GET /admin/kyc': OPS,
  'POST /admin/kyc/:sellerId/decide': OPS,
  'GET /admin/reports': TRUST,
  'GET /admin/reports/:id/conversation': TRUST,
  'POST /admin/reports/:id/resolve': TRUST,
  'GET /admin/grievances': TRUST,
  'POST /admin/grievances/:id/acknowledge': TRUST,
  'POST /admin/grievances/:id/resolve': TRUST,
  // Product moderation
  'POST /admin/products/:id/moderate': OPS,
  // Seller reels: the list and detail for the trust team, moderation for ops
  'GET /admin/reels': TRUST,
  'GET /admin/reels/:id': TRUST,
  'POST /admin/reels/:id/moderation': OPS,
  'GET /admin/reels/:id/comments': TRUST,
  'POST /admin/reel-comments/:id/moderation': OPS,
  // Photos with product dots: staff make them and approve the makers' ones
  'GET /admin/collections': TRUST,
  'GET /admin/collections/categories': TRUST,
  'GET /admin/collections/:id': TRUST,
  'POST /admin/collections': OPS,
  'POST /admin/collections/:id': OPS,
  'POST /admin/collections/:id/moderation': OPS,
  'POST /admin/collections/photo': OPS,
  'GET /admin/collections/photo/:id': OPS,
  // Disputes and refunds (prompt 18/19)
  'GET /admin/disputes': ALL,
  'GET /admin/disputes/:id': ALL,
  'POST /admin/disputes/:id/decide': ['ops', 'finance', 'admin', 'super_admin'],
  'GET /admin/orders/:id/refunds': ALL,
  'POST /admin/orders/:id/refunds': ALL,
  'GET /admin/refunds/waiting': ALL,
  'POST /admin/refunds/:id/approve': MONEY,
  'POST /admin/refunds/:id/reject': MONEY,
  'POST /admin/refunds/:id/retry': MONEY,
  // Commission
  'GET /admin/commission': MONEY,
  'GET /admin/commission/makers': MONEY,
  'POST /admin/commission/proposals': ADMINS,
  'POST /admin/commission/proposals/:id/approve': ADMINS,
  'POST /admin/commission/proposals/:id/reject': ADMINS,
  // Feature flags and kill switches (ops: kill switches only, checked in the API)
  'GET /admin/flags': ALL,
  'POST /admin/flags/:key': ['ops', 'admin', 'super_admin'],
  // Request a Custom metrics (prompt 26)
  'GET /admin/custom-requests/metrics': ALL,
  'GET /admin/festivals': ALL,
  'GET /admin/gifts/metrics': ALL,
  'GET /admin/group-orders/metrics': ALL,
  'GET /admin/festivals/metrics': ALL,
  'POST /admin/festivals': ['admin', 'super_admin'],
} as const satisfies Record<string, readonly StaffRole[]>;
export type AdminRoute = keyof typeof ADMIN_ROUTE_ROLES;

/** Routes under /admin that are not staff routes: the phone-signed-in user starts a session. */
export const ADMIN_SIGN_IN_ROUTES = ['POST /admin/auth/mfa/enroll', 'POST /admin/auth/session'];

/** Roles allowed on a route (for the console's menus). */
export function staffMay(role: StaffRole, route: AdminRoute): boolean {
  return (ADMIN_ROUTE_ROLES[route] as readonly StaffRole[]).includes(role);
}

// ───────────────────────────── Console lists ─────────────────────────────

export const auditSearchSchema = z.object({
  actorId: z.string().uuid().optional(),
  action: z.string().trim().max(80).optional(),
  targetId: z.string().trim().max(80).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  cursor: z.string().uuid().optional(),
});

export const productModerationSchema = z.object({
  status: z.enum(['live', 'held', 'removed']),
  reason: staffReasonSchema,
});
