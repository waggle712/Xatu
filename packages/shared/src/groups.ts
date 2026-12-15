import { z } from 'zod';

/**
 * Order Together (prompt 29). Behind the `group_orders` server flag. A group is a share link,
 * a close time and one pickup slot at one maker. Each member places and pays for their own
 * ordinary order; the maker sees them only after the close, as one combined order.
 */
export const GROUP_MAX_MEMBERS = 20;
/** The close is at least this far ahead, and at most GROUP_MAX_OPEN_DAYS. */
export const GROUP_MIN_OPEN_MINUTES = 30;
export const GROUP_MAX_OPEN_DAYS = 7;
/** The maker gets at least this long between the close and the pickup. */
export const GROUP_PREP_HOURS = 2;

export const createGroupOrderSchema = z.strictObject({
  shopHandle: z.string().min(3).max(40),
  title: z.string().trim().min(2).max(60).optional(),
  closesAt: z.iso.datetime({ offset: true }),
  pickupSlotStart: z.iso.datetime({ offset: true }),
});
export type CreateGroupOrder = z.infer<typeof createGroupOrderSchema>;

export const groupOrderStatusSchema = z.enum(['open', 'closed', 'cancelled']);

/** What a member (or someone with the link) sees. Never other members' names or orders. */
export type GroupOrderView = {
  id: string;
  token: string;
  shareUrl: string;
  title: string | null;
  status: z.infer<typeof groupOrderStatusSchema>;
  organiserName: string;
  isOrganiser: boolean;
  isMember: boolean;
  shop: { handle: string; businessName: string; areaName: string | null };
  closesAt: string;
  pickupSlot: { start: string; end: string };
  members: number;
  paidMembers: number;
  /** My order in this group, if any. */
  myOrderId: string | null;
};

/** The maker's combined order. Members appear by order code only. */
export type SellerGroupOrderView = {
  id: string;
  title: string | null;
  status: z.infer<typeof groupOrderStatusSchema>;
  closesAt: string;
  pickupSlot: { start: string; end: string };
  orders: number;
  totalPaise: number;
  items: { title: string; label: string | null; quantity: number }[];
  memberOrders: { id: string; code: string; status: string; totalPaise: number }[];
  respondBy: string | null;
};

export type GroupMetrics = {
  days: number;
  created: number;
  closed: number;
  /** Closed groups with 2 or more paid members. */
  closedWithTwoPlus: number;
  averagePaidMembers: number;
  memberOrders: number;
};
