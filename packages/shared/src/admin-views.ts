import type { OrderStatus } from './orders.ts';
import type { StaffRole } from './refunds.ts';
import type { DisputeView, GrievanceView, KycQueueItem, ReportQueueItem } from './trust.ts';

// ───────────────────────────── Staff console: what the pages show ─────────────────────────────
// Read-only. A part a role may not see is null (never an empty number), so the console can leave
// it out instead of showing a wrong zero.

export interface AdminShopRef {
  id: string;
  handle: string;
  businessName: string;
  photoUrl: string | null;
}
export interface AdminPersonRef {
  id: string;
  name: string | null;
  /** Only for roles that may open the customer list. */
  phone: string | null;
}

/** How many things are in each state: the menu badges, the bell and the numbers above lists. */
export interface AdminCounts {
  kyc: Record<string, number> | null;
  products: Record<string, number> | null;
  /** By state; a reel its maker deleted counts only under `deleted`. */
  reels: (Record<string, number> & { reported: number; deleted: number; waiting: number }) | null;
  /** Photos with product dots that wait for a decision. */
  collections: { waiting: number } | null;
  disputes: Record<string, number>;
  reports: Record<string, number> | null;
  grievances: (Record<string, number> & { late: number }) | null;
  sellers: Record<string, number>;
  orders: Record<string, number>;
  refunds: { toApprove: number; notSent: number };
  settlements: Record<string, { count: number; netPaise: number }> | null;
  reconciliation: { open: number } | null;
  commissionProposals: number | null;
}

export interface AdminDay {
  /** IST calendar day, YYYY-MM-DD. */
  day: string;
  orders: number;
  customers: number;
  makers: number;
  /** Null for roles without access to money totals. */
  salesPaise: number | null;
  commissionPaise: number | null;
}

export interface AdminOverview {
  days: number;
  totals: {
    customers: number | null;
    makers: number;
    activeProducts: number;
    orders: number;
    openOrders: number;
    /** Paid orders that were not cancelled or fully refunded, all time. */
    salesPaise: number | null;
    /** Commission on completed orders, all time. */
    commissionPaise: number | null;
  };
  /** The same figures for this period and the one before it. */
  period: { orders: number; customers: number; makers: number; salesPaise: number | null };
  previous: { orders: number; customers: number; makers: number; salesPaise: number | null };
  series: AdminDay[];
  /** Paid orders of the period by category. */
  categories: { id: string | null; nameEn: string; items: number; salesPaise: number | null }[];
  statuses: { status: OrderStatus; count: number }[];
  recentOrders: AdminOrderRow[];
  newMakers: AdminSellerRow[];
  newProducts: AdminProductRow[] | null;
  kycWaiting: { sellerId: string; shop: AdminShopRef; submittedAt: string | null }[] | null;
  grievances:
    { id: string; ticket: string; category: string; status: string; dueAt: string }[] | null;
  activity: AdminAuditRow[] | null;
}

export interface AdminUserRow {
  id: string;
  phone: string;
  name: string | null;
  status: string;
  roles: string[];
  createdAt: string;
  deletedAt: string | null;
  /** `role` is null for an employee without marketplace access. */
  staffMember: { role: string | null; active: boolean } | null;
  orderCount: number;
  /** Paid orders that were not cancelled or fully refunded. */
  spentPaise: number;
  shop: { id: string; handle: string } | null;
}

export interface AdminUserDetail extends AdminUserRow {
  language: string;
  city: string | null;
  deletionRequestedAt: string | null;
  lastSignInAt: string | null;
  addresses: {
    id: string;
    name: string;
    phone: string;
    lines: string;
    city: string;
    pincode: string;
    isDefault: boolean;
  }[];
  orders: AdminOrderRow[];
  grievances: {
    id: string;
    ticket: string;
    category: string;
    status: string;
    createdAt: string;
  }[];
  disputes: { id: string; orderCode: string; reason: string; status: string; createdAt: string }[];
  reviews: number;
  following: number;
  savedProducts: number;
}

export interface AdminSellerRow {
  id: string;
  handle: string;
  businessName: string;
  ownerName: string | null;
  areaName: string | null;
  city: string | null;
  status: string;
  verificationStatus: string;
  payoutsHeldAt: string | null;
  payoutsHeldReason: string | null;
  createdAt: string;
  photoUrl: string | null;
  categoryName: string | null;
  productCount: number;
  orderCount: number;
}

export interface AdminSellerDetail extends AdminSellerRow {
  owner: AdminPersonRef;
  coverUrl: string | null;
  storyEn: string | null;
  storyTa: string | null;
  pincode: string | null;
  /** The maker's exact address: only for roles that decide KYC. */
  pickupAddress: string | null;
  pickupAvailable: boolean;
  localDelivery: boolean;
  courierAvailable: boolean;
  localDeliveryFeePaise: number;
  verifiedAt: string | null;
  rating: { average: number | null; count: number };
  followers: number;
  productsByStatus: Record<string, number>;
  ordersByStatus: Record<string, number>;
  salesPaise: number | null;
  commissionPaise: number | null;
  products: AdminProductRow[];
  orders: AdminOrderRow[];
  reels: number;
  kyc: {
    status: string;
    legalName: string | null;
    panLast4: string | null;
    panVerified: boolean;
    bankLast4: string | null;
    bankIfsc: string | null;
    fssaiNumber: string | null;
    fssaiValidUntil: string | null;
    rejectionReason: string | null;
    refused: boolean;
    submittedAt: string | null;
    reviewedAt: string | null;
    reviewerName: string | null;
  } | null;
  /** Staff actions on this shop, newest first; null for roles without the audit log. */
  history: AdminAuditRow[] | null;
}

export interface AdminOrderRow {
  id: string;
  code: string;
  status: OrderStatus;
  totalPaise: number;
  fulfilmentMode: string;
  createdAt: string;
  buyer: AdminPersonRef;
  shop: AdminShopRef;
  /** The first item, to recognise the order by. */
  item: { title: string; photoUrl: string | null; more: number } | null;
  /** The latest payment's state; null when nobody tried to pay. */
  paymentStatus: string | null;
}

export interface AdminOrderDetail extends AdminOrderRow {
  buyerId: string;
  sellerId: string;
  subtotalPaise: number;
  deliveryFeePaise: number;
  /** Null for roles without access to commission. */
  commissionPaise: number | null;
  completedAt: string | null;
  acceptedAt: string | null;
  respondBy: string | null;
  scheduledFor: string | null;
  pickupSlotStart: string | null;
  pickupSlotEnd: string | null;
  /** A gift: the address belongs to the person receiving it and is never shown. */
  gift: boolean;
  /** Where it is delivered: only for roles that may open the customer list. */
  deliveryAddress: string | null;
  items: {
    id: string;
    productId: string;
    title: string;
    variant: string | null;
    quantity: number;
    unitPricePaise: number;
    lineTotalPaise: number;
    commissionBps: number;
    photoUrl: string | null;
  }[];
  timeline: {
    from: string | null;
    to: string;
    actorId: string | null;
    by: 'buyer' | 'maker' | 'staff' | 'system';
    at: string;
  }[];
  payments: {
    id: string;
    status: string;
    amountPaise: number;
    providerPaymentId: string | null;
    verifiedBy: string | null;
    failureReason: string | null;
    createdAt: string;
  }[];
  dispute: { id: string; status: string; reason: string } | null;
  settlement: { batchId: string; status: string; netPaise: number } | null;
}

export interface AdminProductRow {
  id: string;
  title: string | null;
  sellerId: string;
  status: string;
  moderationStatus: string;
  updatedAt: string;
  createdAt: string;
  photoUrl: string | null;
  shop: AdminShopRef;
  categoryName: string | null;
  /** The lowest price of its options; null while it has none. */
  fromPaise: number | null;
}

export interface AdminProductDetail extends AdminProductRow {
  titleTa: string | null;
  description: string | null;
  descriptionTa: string | null;
  madeToOrder: boolean;
  leadTimeDays: number | null;
  fulfilmentModes: string[];
  publishedAt: string | null;
  photos: { id: string; thumb: string; full: string; width: number; height: number }[];
  variants: { id: string; label: string | null; pricePaise: number; stock: number }[];
  sold: number;
  openReports: number;
  history: AdminAuditRow[] | null;
}

export interface AdminSettlementRow {
  id: string;
  sellerId: string;
  shop: AdminShopRef;
  businessDay: string;
  status: string;
  grossPaise: number;
  commissionPaise: number;
  netPaise: number;
  approvedAt: string | null;
  exportedAt: string | null;
  paidAt: string | null;
  paymentReference: string | null;
}

export interface AdminSettlementDetail extends AdminSettlementRow {
  commissionGstPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  approvedByName: string | null;
  lines: {
    orderId: string;
    orderCode: string;
    itemsPaise: number;
    deliveryPaise: number;
    grossPaise: number;
    commissionPaise: number;
    commissionGstPaise: number;
    tcsPaise: number;
    tdsPaise: number;
    netPaise: number;
  }[];
}

export interface AdminReconciliationIssue {
  id: string;
  kind: string;
  entityId: string;
  details: unknown;
  createdAt: string;
  resolvedAt: string | null;
  /** How staff solved it. */
  resolution: string | null;
}

export interface AdminReconciliationSummary {
  /** The latest nightly checks, newest first. */
  runs: { day: string; items: number; issues: number; finishedAt: string | null }[];
  openByKind: { kind: string; count: number }[];
  resolved: number;
}

/** One line of Razorpay's settlement report, and whether it matches our records. */
export interface AdminReconciliationItem {
  id: string;
  entityId: string;
  type: string;
  amountPaise: number;
  feePaise: number;
  taxPaise: number;
  settled: boolean;
  day: string;
  matched: boolean;
}

export interface AdminMakerCommission {
  shop: AdminShopRef;
  orders: number;
  itemsPaise: number;
  commissionPaise: number;
}

export interface AdminStaffRow {
  id: string;
  userId: string;
  name: string | null;
  phone: string;
  role: StaffRole;
  active: boolean;
  authenticator: boolean;
  createdAt: string;
  grantedByName: string | null;
  lastSeenAt: string | null;
}

export interface AdminAuditRow {
  id: string;
  adminId: string;
  adminName: string | null;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  createdAt: string;
}

export interface AdminSearchResults {
  orders: { id: string; code: string; status: string; totalPaise: number }[];
  sellers: (AdminShopRef & { status: string })[];
  /** Null when this role may not open that list. */
  users: { id: string; name: string | null; phone: string }[] | null;
  products: { id: string; title: string | null; photoUrl: string | null; shop: string }[] | null;
  grievances: { id: string; ticket: string; status: string }[] | null;
}

/** A dispute with who and what it is about. */
export type AdminDisputeView = DisputeView & {
  order: { id: string; code: string; totalPaise: number };
  buyer: AdminPersonRef;
  maker: AdminShopRef;
  sellerRespondedAt: string | null;
  decidedAt: string | null;
  decidedByName: string | null;
};

export type AdminGrievanceView = GrievanceView & {
  person: AdminPersonRef;
  order: { id: string; code: string } | null;
  /** The staff member who last acted on it. */
  handledByName: string | null;
};

export type AdminKycItem = KycQueueItem & {
  photoUrl: string | null;
  ownerName: string | null;
  areaName: string | null;
  shopStatus: string;
  categoryName: string | null;
};

/** `reelId`: for a comment, the reel it is under (where staff open it). */
export interface ReportTargetRow {
  title: string;
  detail: string | null;
  photoUrl: string | null;
  reelId?: string;
}
export type AdminReportItem = ReportQueueItem & {
  /** What was reported, to recognise it by; null when it no longer exists. */
  target: ReportTargetRow | null;
  handledByName: string | null;
};
