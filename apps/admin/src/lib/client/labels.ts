import type { OrderStatus, StaffRole } from '@xatu/shared';

/** Colour family of a state. Colour never stands alone: the words are always beside it. */
export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'neutral';

type Labels = Record<string, readonly [label: string, tone: Tone]>;

const ORDER: Record<OrderStatus, readonly [string, Tone]> = {
  draft: ['Draft', 'neutral'],
  awaiting_payment: ['Awaiting payment', 'neutral'],
  placed: ['Waiting for maker', 'warn'],
  accepted: ['Accepted', 'info'],
  preparing: ['Preparing', 'info'],
  ready_for_pickup: ['Ready for pickup', 'info'],
  out_for_delivery: ['Out for delivery', 'info'],
  completed: ['Completed', 'good'],
  expired: ['Expired unpaid', 'neutral'],
  cancelled_by_buyer: ['Cancelled by buyer', 'neutral'],
  cancelled_by_seller: ['Cancelled by maker', 'neutral'],
  in_dispute: ['In dispute', 'bad'],
  refunded: ['Refunded', 'neutral'],
  partially_refunded: ['Partly refunded', 'warn'],
};

const LABELS = {
  order: ORDER as Labels,
  payment: {
    initiated: ['Not finished', 'neutral'],
    pending: ['Pending', 'warn'],
    verified: ['Paid', 'good'],
    settlement_eligible: ['Paid, payout due', 'good'],
    settled: ['Paid out', 'good'],
    failed: ['Failed', 'bad'],
    expired: ['Expired', 'neutral'],
    refund_pending: ['Refund in progress', 'warn'],
    partially_refunded: ['Partly refunded', 'warn'],
    refunded: ['Refunded', 'neutral'],
    disputed: ['Disputed', 'bad'],
    reversed: ['Reversed', 'bad'],
  },
  refund: {
    requested: ['Waiting for approval', 'warn'],
    approved: ['Approved', 'info'],
    processing: ['Being sent', 'info'],
    completed: ['Refunded', 'good'],
    rejected: ['Not approved', 'neutral'],
    failed: ['Failed', 'bad'],
  },
  seller: {
    draft: ['Not submitted', 'neutral'],
    kyc_pending: ['Waiting for review', 'warn'],
    active: ['Open', 'good'],
    paused: ['Paused by maker', 'neutral'],
    suspended: ['Suspended', 'bad'],
    closed: ['Closed', 'neutral'],
  },
  verification: {
    unverified: ['Not verified', 'neutral'],
    pending: ['In review', 'warn'],
    verified: ['Verified maker', 'good'],
    rejected: ['Sent back', 'bad'],
  },
  kyc: {
    not_started: ['Not started', 'neutral'],
    submitted: ['New', 'warn'],
    in_review: ['In review', 'info'],
    approved: ['Approved', 'good'],
    rejected: ['Sent back', 'bad'],
    expired: ['Expired', 'bad'],
  },
  moderation: {
    pending: ['Not published', 'neutral'],
    live: ['Live', 'good'],
    held: ['On hold', 'warn'],
    removed: ['Removed', 'bad'],
  },
  product: {
    draft: ['Draft', 'neutral'],
    active: ['On sale', 'good'],
    paused: ['Paused', 'neutral'],
    archived: ['Archived', 'neutral'],
    custom: ['Custom item', 'info'],
    preorder: ['Pre-order', 'info'],
  },
  user: {
    active: ['Active', 'good'],
    suspended: ['Suspended', 'bad'],
  },
  dispute: {
    awaiting_seller: ['Waiting for maker', 'warn'],
    under_review: ['Needs a decision', 'bad'],
    resolved_refund: ['Refunded', 'good'],
    resolved_no_refund: ['Closed, no refund', 'neutral'],
    withdrawn: ['Withdrawn', 'neutral'],
  },
  report: {
    open: ['Open', 'warn'],
    reviewing: ['Reviewing', 'info'],
    actioned: ['Action taken', 'good'],
    dismissed: ['Dismissed', 'neutral'],
  },
  grievance: {
    open: ['New', 'warn'],
    acknowledged: ['Acknowledged', 'info'],
    resolved: ['Resolved', 'good'],
  },
  settlement: {
    pending_approval: ['Waiting for approval', 'warn'],
    approved: ['Approved', 'info'],
    exported: ['Sent to bank', 'info'],
    paid: ['Paid', 'good'],
    cancelled: ['Cancelled', 'neutral'],
  },
  proposal: {
    pending: ['Waiting for approval', 'warn'],
    approved: ['Approved', 'good'],
    rejected: ['Rejected', 'neutral'],
  },
} satisfies Record<string, Labels>;

export type StatusKind = keyof typeof LABELS;

/** "in_review" → "In review": for states without their own wording. */
export const words = (code: string) => {
  const s = code.replaceAll('_', ' ').replaceAll('.', ' ').trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : '';
};

export function statusLabel(kind: StatusKind, code: string): { label: string; tone: Tone } {
  const found = (LABELS[kind] as Labels)[code];
  return found ? { label: found[0], tone: found[1] } : { label: words(code), tone: 'neutral' };
}

export const FULFILMENT: Record<string, string> = {
  pickup: 'Pickup',
  local_delivery: 'Local delivery',
  courier: 'Courier',
};

export const ROLE_NAMES: Record<StaffRole, string> = {
  support: 'Support',
  ops: 'Operations',
  finance: 'Finance',
  admin: 'Admin',
  super_admin: 'Super admin',
};

export const GRIEVANCE_CATEGORY: Record<string, string> = {
  order: 'Order',
  payment_refund: 'Payment or refund',
  seller: 'Maker',
  account_privacy: 'Account and privacy',
  content: 'Content',
  other: 'Other',
};

export const DISPUTE_REASON: Record<string, string> = {
  not_as_described: 'Not as described',
  damaged: 'Arrived damaged',
  missing_items: 'Items missing',
  not_received: 'Not received',
  quality: 'Poor quality',
  other: 'Something else',
};

export const REPORT_TARGET: Record<string, string> = {
  user: 'Person',
  seller: 'Shop',
  product: 'Product',
  review: 'Review',
  conversation: 'Chat',
  reel: 'Reel',
};

export const REPORT_REASON: Record<string, string> = {
  counterfeit: 'Fake or copied',
  prohibited: 'Not allowed to be sold',
  misleading: 'Misleading',
  unsafe: 'Unsafe',
  offensive: 'Offensive',
  scam: 'Scam',
  other: 'Something else',
};

/** What each staff action in the audit log means, in plain words. */
const ACTIONS: Record<string, string> = {
  'user.view': 'Opened a customer page',
  'seller.view': 'Opened a maker page',
  'order.view': 'Opened an order page',
  'conversation.viewed': 'Read a reported chat',
  'product.moderate': 'Changed a product’s visibility',
  'reel.moderation': 'Changed a reel’s visibility',
  'kyc.approve': 'Approved KYC',
  'kyc.reject': 'Sent KYC back',
  'seller.approve': 'Opened a shop after KYC',
  'seller.suspend': 'Suspended a shop',
  'seller.suspend_order': 'Settled an order of a suspended shop',
  'seller.reinstate': 'Reinstated a shop',
  'seller.payout_hold': 'Held a maker’s payouts',
  'seller.payout_release': 'Released a maker’s payouts',
  'refund.create_approved': 'Refunded a buyer',
  'refund.request': 'Asked for a refund',
  'refund.approve': 'Approved a refund',
  'refund.reject': 'Turned down a refund',
  'dispute.decide_refund': 'Decided a dispute with a refund',
  'dispute.decide_no_refund': 'Closed a dispute without a refund',
  'report.actioned': 'Acted on a report',
  'report.dismissed': 'Dismissed a report',
  'commission.propose': 'Proposed a commission change',
  'commission.approve': 'Approved a commission change',
  'commission.reject': 'Rejected a commission change',
  'settlement.approve': 'Approved a payout',
  'settlement.export': 'Sent payouts to the bank file',
  'settlement.reexport': 'Made a bank file again',
  'settlement.mark_paid': 'Marked a payout as paid',
  'festival.created': 'Added a festival',
  'flag.set': 'Changed a feature',
  'kill_switch.set': 'Changed a kill switch',
  'staff.bootstrap': 'Made the first staff member',
  'staff.grant': 'Gave a staff role',
  'staff.deactivate': 'Removed staff access',
  'staff.mfa_enrolled': 'Set up their authenticator',
  'staff.mfa_reset': 'Reset an authenticator',
  'staff.sign_in': 'Signed in',
  'grievance.acknowledge': 'Acknowledged a grievance',
  'grievance.resolve': 'Resolved a grievance',
};
export const actionLabel = (action: string) => ACTIONS[action] ?? words(action);

/** Every switch in plain words: what people notice when it is on (or, for a kill switch, off). */
export const FLAG_INFO: Record<string, { name: string; about: string }> = {
  fresh_today: {
    name: 'Fresh Today',
    about: 'Makers post what they made today, and buyers see it first on Home.',
  },
  new_batch_push: {
    name: 'New batch alerts',
    about: 'Followers get one notification when a maker posts a new batch.',
  },
  wishlist_alerts: {
    name: 'Saved product alerts',
    about: 'People hear about a price drop or new stock of something they saved.',
  },
  seller_nudges: {
    name: 'Reminders for makers',
    about: 'Makers are reminded about low stock and about posting today’s batch.',
  },
  weekly_digest: {
    name: 'Friday digest',
    about: 'People who asked for it get “New near you this week” on Fridays at 6 pm.',
  },
  custom_requests: {
    name: 'Request a Custom',
    about: 'Buyers describe what they want, and makers send quotes.',
  },
  festival_preorders: {
    name: 'Festival pre-orders',
    about: 'Buyers order ahead for the festivals listed under Festivals.',
  },
  gifts: {
    name: 'Gift in Trichy',
    about: 'Buyers send an order to someone else, who chooses the time.',
  },
  group_orders: {
    name: 'Order Together',
    about: 'Neighbours join one order from the same maker, each paying their own part.',
  },
  shop_chat: { name: 'Shop chat', about: 'Buyers and makers write to each other before an order.' },
  reels: { name: 'Reels', about: 'Makers post short videos, and buyers watch them in the app.' },
  whatsapp_otp: {
    name: 'WhatsApp sign-in codes',
    about: 'Sign-in codes go to WhatsApp first, with SMS as the backup.',
  },
  checkout: { name: 'Checkout', about: 'Off: nobody can place or pay for a new order.' },
  seller_signups: { name: 'New shops', about: 'Off: nobody can open a new shop.' },
  push_campaigns: {
    name: 'Marketing notifications',
    about: 'Off: no marketing notifications go out. Order updates still do.',
  },
  custom_products: {
    name: 'Customise this product',
    about: 'Off: no new requests to change a product. Open ones carry on.',
  },
};

/** What a payment check found, and what a person should do. */
export const RECON_KIND: Record<string, { name: string; todo: string }> = {
  amount_mismatch: {
    name: 'Amounts differ',
    todo: 'Razorpay’s amount is not ours. Compare both before paying the maker.',
  },
  missing_in_report: {
    name: 'Missing at Razorpay',
    todo: 'We recorded it, but Razorpay’s report doesn’t have it yet.',
  },
  unknown_in_report: {
    name: 'Missing here',
    todo: 'Razorpay has it, but we have no record of it.',
  },
};
export const RECON_TYPE: Record<string, string> = {
  payment: 'Payment',
  refund: 'Refund',
  adjustment: 'Adjustment',
  transfer: 'Transfer',
};
