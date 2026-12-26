import type { Prisma } from '../../generated/prisma/client.js';

/**
 * What account deletion does to every table (prompt 21). `data-map.spec.ts` fails when a
 * table is added without an entry here, so personal data can't slip past deletion unnoticed.
 * The wipe itself is `wipeTx` in privacy.service.ts; docs/privacy-data-map.md explains it.
 *
 * - delete: rows of the person are removed.
 * - anonymise: rows stay (other records point to them) without anything that identifies them.
 * - retain: kept for a legal reason; personal parts are copied to retained_records first when
 *   the live row is anonymised.
 * - none: holds no personal data about the person (ids, money, catalogue, platform config).
 */
export type DataAction = 'delete' | 'anonymise' | 'retain' | 'none';

export const DATA_MAP: Record<Prisma.ModelName, { action: DataAction; why: string }> = {
  User: {
    action: 'anonymise',
    why: 'Row kept (orders, ledger and audit point to it); phone and Firebase id replaced, name and city cleared.',
  },
  Session: { action: 'delete', why: 'Revoked at the request, deleted at the wipe (IP, device).' },
  DeviceToken: { action: 'delete', why: 'Deleted at the request.' },
  ConsentRecord: {
    action: 'retain',
    why: 'Proof of what was agreed and when; holds only purpose, version and times.',
  },
  AccountDeletion: { action: 'retain', why: 'Proof of the deletion; no personal data.' },
  RetainedRecord: {
    action: 'retain',
    why: 'The retention store itself; purged after retain_until by an operator.',
  },
  SellerProfile: {
    action: 'anonymise',
    why: 'Copied to retention (kind shop); name, handle, story, area, pickup point and location cleared; status closed.',
  },
  SellerKyc: {
    action: 'anonymise',
    why: 'Copied to retention (kind kyc) for tax law; legal name, PAN and bank details cleared.',
  },
  ShopFollow: { action: 'delete', why: 'Follows by the person and of their shop.' },
  Category: { action: 'none', why: 'Catalogue.' },
  Product: { action: 'anonymise', why: 'Listings archived; photos deleted with the media.' },
  ProductVariant: { action: 'none', why: 'Prices and stock.' },
  StockMovement: { action: 'none', why: 'Stock history (ids and counts).' },
  ProductMedia: { action: 'delete', why: 'Links to the deleted photos.' },
  SavedProduct: { action: 'delete', why: 'The wishlist.' },
  MediaAsset: {
    action: 'delete',
    why: 'Files deleted (outbox, after commit); rows marked rejected (account_deleted).',
  },
  Address: { action: 'delete', why: 'Saved addresses.' },
  Cart: { action: 'delete', why: 'The bag.' },
  CartItem: { action: 'delete', why: 'The bag.' },
  InventoryReservation: {
    action: 'none',
    why: 'Stock holds (ids and counts), expire on their own.',
  },
  Order: {
    action: 'retain',
    why: 'Tax and consumer law: copied to retention (kind order, with the delivery address and payer); live address cleared. The shop name in seller_snapshot stays in the buyer’s own order history.',
  },
  OrderItem: { action: 'retain', why: 'Line items (titles, prices); copied with the order.' },
  OrderEvent: { action: 'none', why: 'Status history (ids, times, actor role).' },
  Payment: { action: 'retain', why: 'Financial record (provider ids and amounts).' },
  PaymentWebhookEvent: {
    action: 'anonymise',
    why: 'Kept for reconciliation; payer phone, email and UPI id removed from the payload.',
  },
  RefundRequest: { action: 'retain', why: 'Financial record (amounts, status, staff reason).' },
  CommissionRule: { action: 'none', why: 'Platform config.' },
  CommissionRuleProposal: { action: 'none', why: 'Platform config (staff ids).' },
  LedgerAccount: { action: 'none', why: 'Accounts named by id only.' },
  LedgerTransaction: { action: 'retain', why: 'Append-only ledger (ids and amounts).' },
  LedgerEntry: { action: 'retain', why: 'Append-only ledger (ids and amounts).' },
  IdempotencyRecord: {
    action: 'delete',
    why: 'The person’s own; and every expired record each night (they can copy order views).',
  },
  Review: {
    action: 'anonymise',
    why: 'Rating and text stay (the maker’s earned rating), shown without a name; photos deleted; a deleted maker’s replies cleared.',
  },
  Report: { action: 'anonymise', why: 'Kept for moderation history; free-text details cleared.' },
  Dispute: {
    action: 'retain',
    why: 'Copied to retention (kind dispute); live description and evidence photos removed; a deleted maker’s answer cleared.',
  },
  Grievance: {
    action: 'retain',
    why: 'IT Rules record: copied to retention (kind grievance); live description cleared.',
  },
  OrderMessage: {
    action: 'anonymise',
    why: 'The person’s messages emptied; the other side’s stay.',
  },
  ShopConversation: {
    action: 'none',
    why: 'Holds ids and read times only; the thread stays for the other side, the person’s words are in ShopMessage.',
  },
  ShopMessage: {
    action: 'anonymise',
    why: 'The person’s chat messages emptied (body, photos); the other side’s stay.',
  },
  ChatBlock: { action: 'delete', why: 'Chat blocks set by or against the person.' },
  Notification: { action: 'delete', why: 'The person’s inbox.' },
  NotificationDelivery: { action: 'delete', why: 'Removed with the notifications.' },
  StaffMember: { action: 'none', why: 'Deletion is refused while staff access is active.' },
  Employee: {
    action: 'none',
    why: 'The employment record (name, contact, designation) belongs to the company, not the shopping account. Deletion of the account is refused while the person can sign in to the console.',
  },
  EmployeeDesignation: { action: 'none', why: 'Employment record.' },
  EmployeeDepartment: { action: 'none', why: 'Employment record.' },
  EmployeePermission: { action: 'none', why: 'Employment record.' },
  Department: { action: 'none', why: 'Company setup.' },
  Designation: { action: 'none', why: 'Company setup.' },
  OrgLevel: { action: 'none', why: 'Company setup.' },
  Task: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  TaskDependency: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  TaskEvent: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  TaskRepeat: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  PointRule: { action: 'none', why: 'Company setup.' },
  PointEntry: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  Achievement: { action: 'none', why: 'Company setup.' },
  EmployeeAchievement: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  PeopleSettings: { action: 'none', why: 'Company setup.' },
  PeopleNotice: { action: 'none', why: 'Staff notices in the console.' },
  PeopleNoticePrefs: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  PeopleFile: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  EngBug: { action: 'none', why: 'Engineering record of the company.' },
  EngRelease: { action: 'none', why: 'Engineering record of the company.' },
  EngSignature: { action: 'none', why: 'Engineering record of the company.' },
  EngLink: { action: 'none', why: 'Engineering record of the company.' },
  EngDeployment: { action: 'none', why: 'Engineering record of the company.' },
  EngIncident: { action: 'none', why: 'Engineering record of the company.' },
  EngEvent: { action: 'none', why: 'Engineering record of the company.' },
  EngAsset: { action: 'none', why: 'Engineering record of the company.' },
  EngCost: { action: 'none', why: 'Engineering record of the company.' },
  EngBudget: { action: 'none', why: 'Engineering record of the company.' },
  AttendanceDay: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  AttendanceFix: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  Holiday: { action: 'none', why: 'Company setup.' },
  LeaveType: { action: 'none', why: 'Company setup.' },
  LeaveRequest: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  Announcement: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  AnnouncementRead: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  HrCase: { action: 'none', why: 'Employment record; feedback sent without a name stores nobody.' },
  HrCaseMessage: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  Recognition: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  Survey: { action: 'none', why: 'Company setup.' },
  SurveyDone: { action: 'none', why: 'Who answered a staff survey; never what they answered.' },
  SurveyAnswer: { action: 'none', why: 'Staff survey answers, with no person or time.' },
  JobOpening: { action: 'none', why: 'Company setup.' },
  Candidate: {
    action: 'none',
    why: 'Applicants, not accounts: staff erase their details in the console (POST candidates/:id/erase).',
  },
  Checklist: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  ChecklistStep: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  Resignation: { action: 'none', why: 'Employment record of the team, not the shopping account.' },
  ReviewRound: { action: 'none', why: 'Company setup.' },
  PerformanceReview: {
    action: 'none',
    why: 'Employment record of the team, not the shopping account.',
  },
  Milestone: { action: 'none', why: 'Company setup.' },
  StaffMfa: { action: 'none', why: 'Staff only; removed when access is removed.' },
  AdminSession: { action: 'none', why: 'Staff only; ended when access is removed.' },
  AdminAuditLog: {
    action: 'retain',
    why: 'Append-only audit of staff actions (legal and security record).',
  },
  OutboxEvent: {
    action: 'none',
    why: 'Ids only; the deletion event carries the Firebase id until processed.',
  },
  SearchTransliteration: { action: 'none', why: 'Search dictionary.' },
  FinanceRate: { action: 'none', why: 'Tax rates.' },
  SettlementBatch: { action: 'retain', why: 'Payout record (ids and amounts).' },
  SettlementLine: { action: 'retain', why: 'Payout record (ids and amounts).' },
  ReconciliationRun: { action: 'none', why: 'Finance checks.' },
  ReconciliationItem: { action: 'retain', why: 'Finance checks (provider ids and amounts).' },
  ReconciliationIssue: { action: 'retain', why: 'Finance checks (ids and amounts).' },
  Batch: { action: 'retain', why: "A shop's batch (no personal data); goes with the shop." },
  CustomRequest: {
    action: 'anonymise',
    why: "Quotes and orders point to it; the buyer's words and rounded point are cleared, open ones cancelled. The voice note and photo go with the person's media.",
  },
  Quote: {
    action: 'retain',
    why: "A maker's price and date; open quotes are withdrawn with the shop.",
  },
  CustomRequestReport: {
    action: 'anonymise',
    why: 'Kept for moderation history; the free-text note is cleared.',
  },
  ProductCustomise: {
    action: 'none',
    why: 'What buyers may change on a product; no personal data. Turned off with the shop.',
  },
  Customisation: {
    action: 'anonymise',
    why: "Orders point to it; the buyer's words and choices are cleared, open ones cancelled (or declined when the shop goes). The photo goes with the person's media.",
  },
  CustomisationMessage: {
    action: 'anonymise',
    why: 'The person’s questions and answers emptied; the other side’s stay.',
  },
  GroupOrder: {
    action: 'retain',
    why: 'A group order (prompt 29): the maker, the organiser, a title and times. No personal data beyond the organiser link; kept with the orders it grouped.',
  },
  GroupOrderMember: {
    action: 'delete',
    why: "Who joined a group order. Deleted with the person's account; their order itself is kept like any order.",
  },
  GiftOrder: {
    action: 'anonymise',
    why: "The recipient's name, number, card and voice note go (the sender's order and the keyed phone hash stay); also cleared 7 days after delivery.",
  },
  FestivalCampaign: { action: 'retain', why: 'Platform festival calendar (no personal data).' },
  PreorderWindow: {
    action: 'retain',
    why: "A shop's pre-order window (no personal data); closed when the shop is deleted.",
  },
  FeatureFlag: {
    action: 'retain',
    why: 'Feature switches; holds only a staff id, kept for the audit.',
  },
  Reel: {
    action: 'anonymise',
    why: "A seller's reels stay as rows but are marked deleted (deletedAt), and the caption and heldReason are cleared, when the shop is wiped; the video and cover files (public or private copy) are deleted with the owner's media. When a wiped person's likes are deleted, likeCount on other sellers' reels drops by one per like (never below 0).",
  },
  ReelProduct: { action: 'delete', why: "The wiped shop's reel-to-listing links are deleted." },
  ReelComment: {
    action: 'delete',
    why: 'What the person wrote under reels; each reel’s count goes down with them.',
  },
  Collection: {
    action: 'anonymise',
    why: "The wiped shop's photos with product dots are hidden and their words cleared; the photo file goes with the person's other photos.",
  },
  CollectionProduct: {
    action: 'delete',
    why: "Which of the wiped shop's listings were marked in its photos.",
  },
  ReelLike: { action: 'delete', why: 'Reels the person liked.' },
  ReelWatch: {
    action: 'delete',
    why: "The person's viewing marks (viewer key 'u:<userId>'). Every watch row, signed in or not, is kept only 8 IST days before today (daily prune, Ruling 26).",
  },
  ReelEdit: {
    action: 'delete',
    why: "The wiped shop's reel edit history (holds old captions) is deleted.",
  },
  OtpChallenge: {
    action: 'delete',
    why: 'WhatsApp login codes for the phone number (code and proof only as hashes, IP as an HMAC). Every row is kept only 24 hours (daily prune); the wipe deletes any left for the number.',
  },
};
