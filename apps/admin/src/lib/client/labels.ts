import type { OrderStatus, StaffRole, TaskStatus } from '@xatu/shared';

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

const TASK: Record<TaskStatus, readonly [string, Tone]> = {
  draft: ['Draft', 'neutral'],
  assigned: ['Assigned', 'info'],
  accepted: ['Accepted', 'info'],
  in_progress: ['In progress', 'info'],
  blocked: ['Blocked', 'bad'],
  submitted: ['Handed in', 'warn'],
  under_review: ['Under review', 'warn'],
  revision_requested: ['Changes asked', 'warn'],
  approved: ['Approved', 'good'],
  completed: ['Completed', 'good'],
  cancelled: ['Cancelled', 'neutral'],
};

const LABELS = {
  task: TASK as Labels,
  priority: {
    low: ['Low', 'neutral'],
    medium: ['Medium', 'info'],
    high: ['High', 'warn'],
    critical: ['Critical', 'bad'],
  },
  employee: {
    active: ['Active', 'good'],
    probation: ['On probation', 'info'],
    on_leave: ['On leave', 'info'],
    notice_period: ['Notice period', 'warn'],
    resigned: ['Resigned', 'neutral'],
    terminated: ['Terminated', 'neutral'],
    inactive: ['Inactive', 'neutral'],
  },
  request: {
    pending: ['Waiting', 'warn'],
    approved: ['Approved', 'good'],
    rejected: ['Not approved', 'bad'],
    cancelled: ['Cancelled', 'neutral'],
  },
  attendance: {
    in: ['Working', 'good'],
    finished: ['Finished', 'neutral'],
    leave: ['On leave', 'info'],
    not_yet: ['Not checked in', 'neutral'],
  },
  case: {
    open: ['New', 'warn'],
    in_progress: ['Being handled', 'info'],
    closed: ['Closed', 'neutral'],
  },
  opening: {
    open: ['Open', 'good'],
    paused: ['Paused', 'warn'],
    closed: ['Closed', 'neutral'],
  },
  resignation: {
    submitted: ['Waiting', 'warn'],
    accepted: ['Accepted', 'info'],
    declined: ['Not accepted', 'neutral'],
    withdrawn: ['Withdrawn', 'neutral'],
    ended: ['Ended', 'neutral'],
  },
  milestone: {
    planned: ['Planned', 'neutral'],
    active: ['Under way', 'info'],
    done: ['Done', 'good'],
  },
  bug: {
    reported: ['New', 'warn'],
    triaged: ['Sorted', 'info'],
    assigned: ['Given out', 'info'],
    in_progress: ['Being fixed', 'info'],
    fixed: ['Fixed, not handed over', 'info'],
    ready_for_qa: ['Ready to check', 'warn'],
    testing: ['Being checked', 'warn'],
    rejected: ['Not fixed yet', 'bad'],
    verified: ['Fixed and checked', 'good'],
    closed: ['Closed', 'neutral'],
    not_a_bug: ['Not a bug', 'neutral'],
  },
  severity: {
    p0: ['P0 Critical', 'bad'],
    p1: ['P1 High', 'warn'],
    p2: ['P2 Medium', 'info'],
    p3: ['P3 Low', 'neutral'],
  },
  release: {
    draft: ['Draft', 'neutral'],
    candidate: ['Being checked', 'warn'],
    approved: ['Approved', 'good'],
    released: ['Live', 'good'],
    rolled_back: ['Taken back', 'bad'],
    withdrawn: ['Withdrawn', 'neutral'],
  },
  deploy: {
    running: ['Under way', 'info'],
    succeeded: ['Worked', 'good'],
    failed: ['Failed', 'bad'],
  },
  incident: {
    detected: ['Detected', 'bad'],
    acknowledged: ['Seen', 'warn'],
    investigating: ['Looking for the cause', 'warn'],
    mitigating: ['Being repaired', 'info'],
    resolved: ['Resolved', 'good'],
    postmortem: ['Closed with lessons', 'neutral'],
  },
  sev: {
    sev1: ['SEV-1', 'bad'],
    sev2: ['SEV-2', 'warn'],
    sev3: ['SEV-3', 'info'],
    sev4: ['SEV-4', 'neutral'],
  },
  asset: {
    active: ['In use', 'good'],
    planned: ['Planned', 'info'],
    off: ['Switched off', 'neutral'],
    unknown: ['Unknown', 'warn'],
  },
  check: {
    success: ['Passed', 'good'],
    failure: ['Failed', 'bad'],
    pending: ['Running', 'info'],
    none: ['Not finished', 'neutral'],
  },
  pull: {
    open: ['Open', 'info'],
    merged: ['Merged', 'good'],
    closed: ['Closed', 'neutral'],
  },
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
    // Not a status of its own: `rejected`, marked as refused.
    refused: ['Refused', 'bad'],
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

/** Someone who may sign in here: with a marketplace role, or only for the team pages. */
export const staffLabel = (role: string | null) =>
  role ? `Staff, ${ROLE_NAMES[role as StaffRole]}` : 'Employee';

export const EMPLOYMENT: Record<string, string> = {
  full_time: 'Full-time',
  part_time: 'Part-time',
  intern: 'Intern',
  contract: 'Contract',
  freelancer: 'Freelancer',
};
export const MODE: Record<string, string> = {
  office: 'At the office',
  remote: 'From home',
  hybrid: 'Both',
};
export const DIFFICULTY: Record<string, string> = {
  basic: 'Basic',
  normal: 'Normal',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  critical: 'Critical',
};
export const EVERY: Record<string, string> = {
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
};
export const STAGE: Record<string, string> = {
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  not_selected: 'Not selected',
};
export const FOUNDER: Record<string, string> = { founder: 'Founder', co_founder: 'Co-founder' };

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
  reel_comment: 'Comment',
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
  'eng_bug.changed': 'Changed who fixes or checks a bug, or how bad it is',
  'eng_release.created': 'Prepared a release',
  'eng_release.changed': 'Changed a release',
  'eng_release.signed_qa': 'Signed a release, or said no, as QA',
  'eng_release.signed_tech': 'Signed a release, or said no, as Tech Lead',
  'eng_release.signed_cto': 'Signed a release, or said no, as technical head',
  'eng_release.released': 'Marked a release as live',
  'eng_release.rolled_back': 'Wrote down that a release was taken back',
  'eng_release.withdrawn': 'Withdrew a release',
  'eng_deployment.recorded': 'Wrote down a deployment',
  'eng_incident.opened': 'Reported an incident',
  'eng_incident.changed': 'Updated an incident',
  'eng_asset.added': 'Added a server, address or service to the list',
  'eng_asset.changed': 'Changed a server, address or service on the list',
  'eng_asset.removed': 'Took a server, address or service off the list',
  'eng_cost.added': 'Added a bill or estimate',
  'eng_cost.crossed_out': 'Crossed out a bill or estimate',
  'eng_budget.changed': 'Changed the monthly budget for engineering',
  'user.view': 'Opened a customer page',
  'seller.view': 'Opened a maker page',
  'order.view': 'Opened an order page',
  'conversation.viewed': 'Read a reported chat',
  'product.moderate': 'Changed a product’s visibility',
  'reel.moderation': 'Changed a reel’s visibility',
  'reel_comment.moderation': 'Hid or showed a comment',
  'collection.create': 'Made a collection',
  'collection.update': 'Changed a collection',
  'collection.moderation': 'Changed a collection’s visibility',
  'kyc.approve': 'Approved KYC',
  'kyc.reject': 'Sent KYC back',
  'kyc.refuse': 'Refused a shop',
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
  'refund.retry': 'Tried a refund again',
  'reconciliation.resolve': 'Solved a mismatch with Razorpay',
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
  'employee.view': 'Opened an employee record',
  'employee.created': 'Added an employee',
  'employee.changed': 'Changed an employee record',
  'employee.status': 'Changed an employee’s status',
  'employee.manager': 'Changed who someone reports to',
  'employee.permissions': 'Changed someone’s permissions',
  'employee.sign_in_on': 'Let an employee sign in',
  'employee.sign_in_off': 'Stopped an employee’s sign-in',
  'department.created': 'Added a department',
  'department.changed': 'Changed a department',
  'designation.created': 'Added a designation',
  'designation.changed': 'Changed a designation',
  'org_level.saved': 'Changed a level',
  'people_settings.changed': 'Changed the HR settings',
  'leave_type.created': 'Added a leave type',
  'leave_type.changed': 'Changed a leave type',
  'holiday.added': 'Added a holiday',
  'holiday.removed': 'Removed a holiday',
  'points.adjusted': 'Corrected points',
  'points.reversed': 'Reversed points',
  'achievement.created': 'Added an achievement',
  'achievement.changed': 'Changed an achievement',
  'achievement.given': 'Gave an achievement',
  'task_repeat.created': 'Set up a repeating task',
  'task_repeat.stopped': 'Stopped a repeating task',
  'announcement.published': 'Published an announcement',
  'announcement.archived': 'Took down an announcement',
  'hr_case.view': 'Opened a confidential request',
  'hr_case.status': 'Changed an HR request',
  'recognition.hidden': 'Hid a thank-you',
  'survey.created': 'Started a survey',
  'survey.closed': 'Closed a survey',
  'opening.created': 'Added a job opening',
  'opening.changed': 'Changed a job opening',
  'candidate.added': 'Added a candidate',
  'candidate.changed': 'Changed a candidate',
  'candidate.erased': 'Erased a candidate’s details',
  'onboarding.started': 'Started onboarding',
  'onboarding.finished': 'Finished onboarding',
  'offboarding.started': 'Started offboarding',
  'offboarding.finished': 'Finished offboarding',
  'review_round.started': 'Started a review round',
  'review_round.closed': 'Closed a review round',
  'milestone.created': 'Added a milestone',
  'milestone.changed': 'Changed a milestone',
  'report.downloaded': 'Downloaded a report',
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
  reel_comments: {
    name: 'Comments on reels',
    about: 'Buyers write under reels. Phone numbers and payment ids are masked.',
  },
  collections: {
    name: 'Collections',
    about: 'Photos with several products marked by dots, on Home and category pages.',
  },
  reel_review: {
    name: 'Approve new reels first',
    about: 'Off: a new reel is live as soon as the maker posts it.',
  },
  festival_themes: {
    name: 'Festival looks',
    about: 'The garland on Home, the festival card and the greeting when the app opens.',
  },
  play: {
    name: 'Small games',
    about: "Today's kolam and “Which do you like?” on Home.",
  },
  whatsapp_otp: {
    name: 'WhatsApp sign-in codes',
    about: 'Sign-in codes go to WhatsApp first, with SMS as the backup.',
  },
  online_orders: {
    name: 'Online orders and payment',
    about:
      'Shows the bag, checkout and maker orders in every app. Works only when the server has payment keys. To pause new orders for a while, use Checkout instead.',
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
  refund_outside_app: {
    name: 'Refunded on the Razorpay site',
    todo: 'The order doesn’t know about this refund. Put the maker’s payouts on hold until it is sorted out.',
  },
  refunded_twice: {
    name: 'Refunded twice',
    todo: 'A refund that had failed went through after another was sent. The maker doesn’t pay for it. Ask the buyer for the extra one back.',
  },
  second_payment: {
    name: 'Paid twice',
    todo: 'Razorpay took two payments for one order. Send the second one back.',
  },
  settlement_blocked: {
    name: 'Payout can’t be worked out',
    todo: 'A tax rate is missing, or the payout would be below zero. The order waits until it is fixed.',
  },
  needs_review: {
    name: 'Adjustment at Razorpay',
    todo: 'Razorpay added or took money itself. Check why on the Razorpay site.',
  },
};
export const RECON_TYPE: Record<string, string> = {
  payment: 'Payment',
  refund: 'Refund',
  adjustment: 'Adjustment',
  transfer: 'Transfer',
};
