import { HttpStatus, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  type ConsentDecision,
  type ConsentState,
  CUSTOMISATION_OPEN,
  DELETION_COOLING_OFF_DAYS,
  type DeletionBlocker,
  type DeletionRequest,
  type DeletionScheduled,
  type DeletionStatus,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import { OutboxRelay } from '../../outbox/outbox.relay.js';
import { phoneHash } from '../orders/gift-link.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  FirebaseVerifier,
  InvalidFirebaseTokenError,
  type VerifiedPhoneIdentity,
} from '../identity/firebase-verifier.js';
import { OtpService } from '../identity/otp/otp.service.js';
import { sellerAccountCode } from '../ledger/postings.js';
import { MediaService } from '../media/media.service.js';
import { consentStates, recordDecisions } from './consents.js';

type Tx = Prisma.TransactionClient;

/** A phone sign-in (or a WhatsApp code check) must be this recent to delete an account. */
const REAUTH_MAX_AGE_MS = 10 * 60_000;
const OPEN_ORDER_STATUSES = [
  'awaiting_payment',
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'in_dispute',
] as const;
const OPEN_DISPUTE_STATUSES = ['awaiting_seller', 'under_review'] as const;
const OPEN_REFUND_STATUSES = ['requested', 'approved', 'processing'] as const;
/** Razorpay payment entity fields that identify the payer. */
const PAYER_FIELDS = ['contact', 'email', 'vpa', 'card_id', 'bank', 'wallet'];

/**
 * Prompt 21: consent, data export and account deletion. What happens to each table is listed
 * in `data-map.ts` (a test fails when a new table is not classified there).
 */
@Injectable()
export class PrivacyService implements OnModuleInit {
  private readonly logger = new Logger(PrivacyService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly firebase: FirebaseVerifier,
    private readonly relay: OutboxRelay,
    private readonly media: MediaService,
    private readonly otp: OtpService,
  ) {}

  onModuleInit(): void {
    // Side effects of a wipe, retried by the outbox (and parked if they keep failing).
    this.relay.on('identity.user_deleted', async (m) => {
      const { firebaseUid, mediaIds } = m.payload as {
        firebaseUid: string | null;
        mediaIds: string[];
      };
      // Null: signed up with a WhatsApp code and never by SMS, so there is no Firebase user.
      if (firebaseUid && !firebaseUid.startsWith('deleted:')) {
        await this.firebase.deleteUser(firebaseUid);
      }
      if (mediaIds?.length) await this.media.deleteFiles(mediaIds);
    });
  }

  // ── Consent ──

  consents(userId: string): Promise<ConsentState[]> {
    return consentStates(this.prisma, userId);
  }

  async decide(userId: string, decisions: ConsentDecision[]): Promise<ConsentState[]> {
    await this.prisma.$transaction((tx) => recordDecisions(tx, userId, decisions));
    return this.consents(userId);
  }

  // ── Export ──

  /** Everything we hold about this person, as they would see it. No other person's contact. */
  async export(userId: string): Promise<Record<string, unknown>> {
    const p = this.prisma;
    const user = await p.user.findUniqueOrThrow({ where: { id: userId } });
    const shop = await p.sellerProfile.findUnique({ where: { userId }, include: { kyc: true } });
    const [
      consents,
      addresses,
      orders,
      messages,
      shopMessages,
      reviews,
      reports,
      grievances,
      disputes,
      customisations,
    ] = await Promise.all([
      p.consentRecord.findMany({ where: { userId }, orderBy: { grantedAt: 'asc' } }),
      p.address.findMany({ where: { userId, deletedAt: null } }),
      p.order.findMany({
        where: { buyerId: userId },
        include: { items: true, gift: { select: { id: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      p.orderMessage.findMany({ where: { senderId: userId }, orderBy: { createdAt: 'asc' } }),
      p.shopMessage.findMany({
        where: { senderId: userId, redactedAt: null },
        orderBy: { createdAt: 'asc' },
        select: {
          body: true,
          photoIds: true,
          createdAt: true,
          conversation: { select: { seller: { select: { handle: true } } } },
        },
      }),
      p.review.findMany({ where: { buyerId: userId } }),
      p.report.findMany({ where: { reporterId: userId } }),
      p.grievance.findMany({ where: { userId } }),
      p.dispute.findMany({ where: { buyerId: userId } }),
      p.customisation.findMany({
        where: { buyerId: userId },
        include: { product: { select: { title: true } }, messages: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    const [saved, follows, notifications, sessions] = await Promise.all([
      p.savedProduct.findMany({ where: { userId }, select: { productId: true, createdAt: true } }),
      p.shopFollow.findMany({
        where: { userId },
        select: { createdAt: true, sourceReelId: true, seller: { select: { handle: true } } },
      }),
      p.notification.findMany({
        where: { userId },
        select: { template: true, params: true, createdAt: true, readAt: true },
      }),
      p.session.findMany({
        where: { userId },
        select: { deviceName: true, createdAt: true, revokedAt: true, expiresAt: true },
      }),
    ]);
    const products = shop
      ? await p.product.findMany({ where: { sellerId: shop.id }, include: { variants: true } })
      : [];
    // Reels: the shop's own (with tags and caption edits) and the reels the person liked.
    const [reels, reelLikes, reelWatches, reelComments, collections] = await Promise.all([
      shop
        ? p.reel.findMany({
            where: { sellerId: shop.id },
            include: {
              products: { orderBy: { position: 'asc' }, select: { productId: true } },
              edits: {
                orderBy: { createdAt: 'asc' },
                select: { before: true, after: true, createdAt: true },
              },
            },
            orderBy: { createdAt: 'asc' },
          })
        : [],
      p.reelLike.findMany({
        where: { userId },
        select: { reelId: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      // Watch history recorded while signed in (a signed-out phone's rows aren't tied to them).
      p.reelWatch.findMany({
        where: { viewerKey: `u:${userId}` },
        select: { reelId: true, day: true, completed: true, lastSeenAt: true },
        orderBy: [{ day: 'asc' }, { reelId: 'asc' }],
      }),
      p.reelComment.findMany({
        where: { userId, deletedAt: null },
        select: { reelId: true, body: true, moderationStatus: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      shop
        ? p.collection.findMany({
            where: { sellerId: shop.id, deletedAt: null },
            select: {
              titleEn: true,
              titleTa: true,
              bodyEn: true,
              bodyTa: true,
              moderationStatus: true,
              heldReason: true,
              products: { select: { productId: true, x: true, y: true } },
              createdAt: true,
            },
            orderBy: { createdAt: 'asc' },
          })
        : [],
    ]);

    return plain<Record<string, unknown>>({
      exportedAt: new Date(),
      profile: {
        id: user.id,
        phone: user.phone,
        name: user.name,
        language: user.language,
        city: user.city,
        createdAt: user.createdAt,
      },
      consents: consents.map((c) => ({
        purpose: c.purpose,
        version: c.version,
        grantedAt: c.grantedAt,
        withdrawnAt: c.withdrawnAt,
      })),
      addresses: addresses.map(({ userId: _u, ...a }) => a),
      orders: orders.map((o) => ({
        id: o.id,
        code: o.code,
        status: o.status,
        fulfilmentMode: o.fulfilmentMode,
        shop: { handle: (o.sellerSnapshot as { handle?: string }).handle ?? null },
        items: o.items.map((i) => ({
          title: i.titleSnapshot,
          quantity: i.quantity,
          unitPricePaise: i.unitPricePaise,
        })),
        subtotalPaise: o.subtotalPaise,
        deliveryFeePaise: o.deliveryFeePaise,
        totalPaise: o.totalPaise,
        // A gift's address is the recipient's, never shown to the sender (prompt 28).
        deliveryAddress: o.gift ? null : o.addressSnapshot,
        createdAt: o.createdAt,
        completedAt: o.completedAt,
      })),
      customRequests: customisations.map((c) => ({
        product: c.product.title,
        status: c.status,
        quantity: c.quantity,
        choices: c.lines,
        note: c.note,
        neededBy: c.neededBy,
        estimatePaise: c.estimatePaise,
        offerPaise: c.offerPaise,
        offerDays: c.offerDays,
        messages: c.messages.filter((m) => m.fromBuyer).map((m) => m.body),
        at: c.createdAt,
      })),
      chatMessages: messages.map((m) => ({ orderId: m.orderId, body: m.body, at: m.createdAt })),
      shopMessages: shopMessages.map((m) => ({
        shop: m.conversation.seller.handle,
        body: m.body,
        photos: m.photoIds.length,
        at: m.createdAt,
      })),
      reviews: reviews.map((r) => ({
        orderItemId: r.orderItemId,
        rating: r.rating,
        body: r.body,
        createdAt: r.createdAt,
      })),
      reports: reports.map((r) => ({
        targetType: r.targetType,
        reason: r.reason,
        details: r.details,
        status: r.status,
        createdAt: r.createdAt,
      })),
      grievances: grievances.map((g) => ({
        ticket: g.ticket,
        category: g.category,
        description: g.description,
        status: g.status,
        resolution: g.resolution,
        createdAt: g.createdAt,
      })),
      disputes: disputes.map((d) => ({
        orderId: d.orderId,
        reason: d.reason,
        description: d.description,
        status: d.status,
        decision: d.decision,
        createdAt: d.createdAt,
      })),
      savedProducts: saved,
      reels: reels.map((r) => ({
        id: r.id,
        caption: r.caption,
        status: r.moderationStatus,
        heldReason: r.heldReason,
        durationMs: r.durationMs,
        productIds: r.products.map((x) => x.productId),
        edits: r.edits,
        views: r.viewCount,
        likes: r.likeCount,
        createdAt: r.createdAt,
        deletedAt: r.deletedAt,
      })),
      reelLikes,
      reelComments,
      collections,
      reelWatches: reelWatches.map((w) => ({
        reelId: w.reelId,
        day: w.day.toISOString().slice(0, 10),
        completed: w.completed,
        lastSeenAt: w.lastSeenAt,
      })),
      following: follows.map((f) => ({
        shop: f.seller.handle,
        since: f.createdAt,
        sourceReelId: f.sourceReelId,
      })),
      notifications,
      signIns: sessions,
      shop: shop
        ? {
            handle: shop.handle,
            businessName: shop.businessName,
            storyEn: shop.storyEn,
            storyTa: shop.storyTa,
            areaName: shop.areaName,
            city: shop.city,
            pincode: shop.pincode,
            pickupAddressLine: shop.pickupAddressLine,
            pickupLandmark: shop.pickupLandmark,
            openingHours: shop.openingHours,
            status: shop.status,
            createdAt: shop.createdAt,
            kyc: shop.kyc
              ? {
                  status: shop.kyc.status,
                  legalName: shop.kyc.legalName,
                  panLast4: shop.kyc.panLast4,
                  bankLast4: shop.kyc.bankLast4,
                  bankIfsc: shop.kyc.bankIfsc,
                  fssaiNumber: shop.kyc.fssaiNumber,
                }
              : null,
            products: products.map((x) => ({
              id: x.id,
              title: x.title,
              titleTa: x.titleTa,
              status: x.status,
              variants: x.variants.map((v) => ({ label: v.label, pricePaise: v.pricePaise })),
            })),
          }
        : null,
    });
  }

  // ── Deletion ──

  async status(userId: string): Promise<DeletionStatus> {
    return {
      blockers: await this.blockers(this.prisma, userId),
      coolingOffDays: DELETION_COOLING_OFF_DAYS,
    };
  }

  /**
   * Schedules the wipe after the cooling-off period and signs the person out everywhere at
   * once (refresh tokens, push tokens; access tokens die because AuthGuard checks the flag).
   * The shop is closed (hidden) at once. Needs a fresh check of the same number: a Firebase SMS
   * sign-in, or a WhatsApp phone proof (spent only if the deletion is scheduled).
   */
  async request(userId: string, body: DeletionRequest): Promise<DeletionScheduled> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    let identity: VerifiedPhoneIdentity | null = null;
    if (body.phoneProof === undefined) {
      try {
        if (body.firebaseIdToken === undefined) throw new InvalidFirebaseTokenError('no token');
        identity = await this.firebase.verify(body.firebaseIdToken);
      } catch (err) {
        if (err instanceof InvalidFirebaseTokenError) throw reauth();
        throw err;
      }
      // An account made with a WhatsApp code has no Firebase id yet: the number decides.
      if (
        identity.phone !== user.phone ||
        (user.firebaseUid !== null && identity.firebaseUid !== user.firebaseUid)
      ) {
        throw wrongNumber();
      }
      if (Date.now() - identity.authTime.getTime() > REAUTH_MAX_AGE_MS) throw reauth();
    }
    const phoneProof = body.phoneProof;

    const dueAt = new Date(Date.now() + DELETION_COOLING_OFF_DAYS * 86_400_000);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
      if (identity && user.firebaseUid === null) {
        // A WhatsApp-only account confirmed by SMS: that sign-in made a Firebase user for this
        // number. Link it (as sign-in would), so the wipe deletes it too. Never take a uid that
        // already belongs to another account, and never overwrite a uid linked meanwhile
        // (conditional on the row, which is locked above).
        const owner = await tx.user.findUnique({
          where: { firebaseUid: identity.firebaseUid },
          select: { id: true },
        });
        if (owner && owner.id !== userId) throw wrongNumber();
        if (!owner) {
          await tx.user.updateMany({
            where: { id: userId, firebaseUid: null, phone: identity.phone, deletedAt: null },
            data: { firebaseUid: identity.firebaseUid },
          });
        }
      }
      if (phoneProof !== undefined) {
        // Spent in this transaction, so a refusal below leaves it unused.
        const proof = await this.otp.consumeProofTx(tx, phoneProof);
        if (proof.phone !== user.phone) throw wrongNumber();
        if (Date.now() - proof.verifiedAt.getTime() > REAUTH_MAX_AGE_MS) throw reauth();
      }
      const blockers = await this.blockers(tx, userId);
      if (blockers.length) {
        throw new AppError(
          'deletion_blocked',
          'Some things need to finish before the account can be deleted.',
          HttpStatus.CONFLICT,
          { blockers },
        );
      }
      const shop = await tx.sellerProfile.findUnique({ where: { userId } });
      await tx.accountDeletion.create({
        data: { userId, dueAt, shopStatusBefore: shop?.status ?? null },
      });
      await tx.user.update({ where: { id: userId }, data: { deletionRequestedAt: new Date() } });
      if (shop)
        await tx.sellerProfile.update({ where: { id: shop.id }, data: { status: 'closed' } });
      await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.deviceToken.deleteMany({ where: { userId } });
      await tx.outboxEvent.create({
        data: { topic: 'identity.deletion_requested', aggregateId: userId, payload: { userId } },
      });
    });
    return { dueAt: dueAt.toISOString() };
  }

  /**
   * The daily job: wipes accounts whose cooling-off ended. One transaction per person. If
   * something opened meanwhile (it can't, since they're signed out, but money can still
   * move), the wipe waits a day. Also clears expired idempotency records, which can hold
   * copies of other people's order views. Returns how many accounts were wiped.
   */
  async runDue(now = new Date()): Promise<number> {
    const due = await this.prisma.accountDeletion.findMany({
      where: { dueAt: { lte: now }, cancelledAt: null, completedAt: null },
      select: { id: true, userId: true },
      take: 200,
    });
    let wiped = 0;
    for (const d of due) {
      try {
        if (await this.wipe(d.id, d.userId)) wiped += 1;
      } catch (err) {
        this.logger.error(
          `Account wipe ${d.id} failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    await this.prisma.idempotencyRecord.deleteMany({ where: { expiresAt: { lt: now } } });
    return wiped;
  }

  private async wipe(deletionId: string, userId: string): Promise<boolean> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        const open = await tx.accountDeletion.findUnique({ where: { id: deletionId } });
        if (!open || open.cancelledAt || open.completedAt) return false;
        const blockers = await this.blockers(tx, userId);
        if (blockers.length) {
          await tx.accountDeletion.update({
            where: { id: deletionId },
            data: { dueAt: new Date(Date.now() + 86_400_000) },
          });
          this.logger.warn(`Account wipe ${deletionId} postponed: ${blockers.map((b) => b.kind)}`);
          return false;
        }
        const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
        const retainUntil = new Date();
        retainUntil.setUTCFullYear(retainUntil.getUTCFullYear() + env.RETENTION_YEARS);
        const summary = await wipeTx(tx, user, retainUntil);
        await tx.accountDeletion.update({
          where: { id: deletionId },
          data: { completedAt: new Date(), summary: summary.counts },
        });
        await tx.outboxEvent.create({
          data: {
            topic: 'identity.user_deleted',
            aggregateId: userId,
            payload: { firebaseUid: user.firebaseUid, mediaIds: summary.mediaIds },
          },
        });
        return true;
      },
      { timeout: 60_000 },
    );
  }

  /** What must finish first. Works on the shared client or inside a transaction. */
  private async blockers(db: Tx, userId: string): Promise<DeletionBlocker[]> {
    const shop = await db.sellerProfile.findUnique({
      where: { userId },
      select: { id: true, payoutsHeldAt: true },
    });
    const mine = shop ? { OR: [{ buyerId: userId }, { sellerId: shop.id }] } : { buyerId: userId };
    const [orders, shopOrders, disputes, refunds, staff] = await Promise.all([
      db.order.count({ where: { buyerId: userId, status: { in: [...OPEN_ORDER_STATUSES] } } }),
      shop
        ? db.order.count({ where: { sellerId: shop.id, status: { in: [...OPEN_ORDER_STATUSES] } } })
        : 0,
      db.dispute.count({ where: { ...mine, status: { in: [...OPEN_DISPUTE_STATUSES] } } }),
      db.refundRequest.count({
        where: {
          order: mine,
          // A failed refund still has to reach the buyer, until another took its place.
          OR: [
            { status: { in: [...OPEN_REFUND_STATUSES] } },
            { status: 'failed', replacedById: null },
          ],
        },
      }),
      db.staffMember.count({ where: { userId, active: true } }),
    ]);
    // A gift still on its way to this person needs their address until it arrives (prompt 28).
    const owner = await db.user.findUnique({ where: { id: userId }, select: { phone: true } });
    const giftsComing = owner
      ? await db.giftOrder.count({
          where: {
            recipientPhoneHash: phoneHash(owner.phone),
            order: { status: { in: [...OPEN_ORDER_STATUSES] } },
          },
        })
      : 0;
    const out: DeletionBlocker[] = [];
    if (orders) out.push({ kind: 'open_orders', count: orders });
    if (shopOrders) out.push({ kind: 'open_shop_orders', count: shopOrders });
    if (disputes) out.push({ kind: 'open_disputes', count: disputes });
    if (refunds) out.push({ kind: 'refunds_in_progress', count: refunds });
    if (shop) {
      const owed = await sellerBalance(db, shop.id);
      if (owed > 0n) out.push({ kind: 'payout_pending', count: 1, amountPaise: owed.toString() });
      if (shop.payoutsHeldAt) out.push({ kind: 'payouts_held', count: 1 });
    }
    if (staff) out.push({ kind: 'staff_access', count: 1 });
    if (giftsComing) out.push({ kind: 'gifts_on_the_way', count: giftsComing });
    return out;
  }
}

/** Paise the platform still owes the maker (seller_payable is a liability: credit = owed). */
async function sellerBalance(db: Tx, sellerId: string): Promise<bigint> {
  const rows = await db.$queryRaw<{ owed: bigint | null }[]>`
    SELECT sum(CASE e.direction WHEN 'credit' THEN e.amount_paise ELSE -e.amount_paise END)::bigint AS owed
    FROM ledger_entries e JOIN ledger_accounts a ON a.id = e.account_id
    WHERE a.code = ${sellerAccountCode(sellerId)}`;
  return rows[0]?.owed ?? 0n;
}

interface WipeSummary {
  counts: Record<string, number>;
  mediaIds: string[];
}

/**
 * Moves order, tax, KYC, dispute and grievance records to the retention store, then removes
 * or anonymises everything else that identifies the person (see data-map.ts). Inside the
 * wipe transaction, with the user row locked.
 */
async function wipeTx(
  tx: Tx,
  user: { id: string; phone: string; name: string | null },
  retainUntil: Date,
): Promise<WipeSummary> {
  const userId = user.id;
  const counts: Record<string, number> = {};
  const keep = async (kind: string, sourceId: string, data: unknown) => {
    await tx.retainedRecord.createMany({
      data: [{ subjectId: userId, kind, sourceId, data: plain(data) as object, retainUntil }],
      skipDuplicates: true,
    });
    counts[`retained_${kind}`] = (counts[`retained_${kind}`] ?? 0) + 1;
  };

  // ── Orders as a buyer: kept for tax and consumer law, then the live copy loses the address.
  const orders = await tx.order.findMany({
    where: { buyerId: userId },
    include: { items: true, payments: true, refundRequests: true, gift: true },
  });
  for (const o of orders) {
    await keep('order', o.id, {
      code: o.code,
      status: o.status,
      fulfilmentMode: o.fulfilmentMode,
      buyer: { phone: user.phone, name: user.name },
      seller: o.sellerSnapshot,
      deliveryAddress: o.gift ? null : o.addressSnapshot,
      items: o.items.map((i) => ({
        title: i.titleSnapshot,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
      })),
      subtotalPaise: o.subtotalPaise,
      deliveryFeePaise: o.deliveryFeePaise,
      commissionPaise: o.commissionPaise,
      totalPaise: o.totalPaise,
      payments: o.payments.map((p) => ({
        providerPaymentId: p.providerPaymentId,
        status: p.status,
        amountPaise: p.amountPaise,
      })),
      refunds: o.refundRequests.map((r) => ({ status: r.status, amountPaise: r.amountPaise })),
      createdAt: o.createdAt,
      completedAt: o.completedAt,
    });
  }
  counts.orders_address_cleared = (
    await tx.order.updateMany({
      where: { buyerId: userId },
      data: { addressSnapshot: Prisma.DbNull },
    })
  ).count;
  // Payer details Razorpay put in its webhooks (phone, email, UPI id) for these orders.
  const providerOrderIds = orders.flatMap((o) =>
    o.payments.map((p) => p.providerOrderId).filter((x): x is string => !!x),
  );
  if (providerOrderIds.length) {
    const paths = PAYER_FIELDS.map((f) => `#- '{payload,payment,entity,${f}}'`).join(' ');
    counts.webhooks_scrubbed = await tx.$executeRawUnsafe(
      `UPDATE payment_webhook_events SET payload = payload ${paths}
       WHERE payload->'payload'->'payment'->'entity'->>'order_id' = ANY($1::text[])`,
      providerOrderIds,
    );
  }

  // ── Disputes and grievances: the record is kept; the live text goes.
  const disputes = await tx.dispute.findMany({ where: { buyerId: userId } });
  for (const d of disputes) {
    await keep('dispute', d.id, {
      orderId: d.orderId,
      reason: d.reason,
      description: d.description,
      status: d.status,
      decision: d.decision,
      sellerResponse: d.sellerResponse,
      createdAt: d.createdAt,
    });
  }
  counts.disputes = (
    await tx.dispute.updateMany({
      where: { buyerId: userId },
      data: { description: '', evidenceMediaIds: [] },
    })
  ).count;
  const grievances = await tx.grievance.findMany({ where: { userId } });
  for (const g of grievances) {
    await keep('grievance', g.id, {
      ticket: g.ticket,
      category: g.category,
      description: g.description,
      status: g.status,
      resolution: g.resolution,
      createdAt: g.createdAt,
    });
  }
  counts.grievances = (
    await tx.grievance.updateMany({ where: { userId }, data: { description: '' } })
  ).count;

  // ── The shop, KYC and products.
  const shop = await tx.sellerProfile.findUnique({ where: { userId }, include: { kyc: true } });
  if (shop) {
    await keep('shop', shop.id, {
      handle: shop.handle,
      businessName: shop.businessName,
      areaName: shop.areaName,
      city: shop.city,
      pincode: shop.pincode,
      pickupAddressLine: shop.pickupAddressLine,
      pickupLandmark: shop.pickupLandmark,
      createdAt: shop.createdAt,
    });
    if (shop.kyc) {
      await keep('kyc', shop.kyc.id, {
        status: shop.kyc.status,
        legalName: shop.kyc.legalName,
        panLast4: shop.kyc.panLast4,
        panVerified: shop.kyc.panVerified,
        bankLast4: shop.kyc.bankLast4,
        bankIfsc: shop.kyc.bankIfsc,
        fssaiNumber: shop.kyc.fssaiNumber,
        reviewedAt: shop.kyc.reviewedAt,
      });
      await tx.sellerKyc.update({
        where: { id: shop.kyc.id },
        data: {
          legalName: null,
          panLast4: null,
          bankToken: null,
          bankLast4: null,
          bankIfsc: null,
          fssaiNumber: null,
          rejectionReason: null,
          // No longer a valid verification once the details are gone.
          status: 'expired',
        },
      });
    }
    // The shop's sell-side records stay (orders, ledger) under an anonymous name.
    await tx.$executeRaw`UPDATE seller_profiles SET
        handle = ${`closed-${shop.id.slice(-12)}`}, business_name = 'Closed shop',
        story_en = NULL, story_ta = NULL, area_name = NULL, pincode = NULL,
        location = NULL, approx_location = NULL, pickup_address_line = NULL,
        pickup_landmark = NULL, cover_media_id = NULL, opening_hours = '{}',
        status = 'closed', updated_at = now()
      WHERE id = ${shop.id}::uuid`;
    counts.products_archived = (
      await tx.product.updateMany({
        // One-off items from quotes stay `custom` (they only ever sell to one buyer).
        where: { sellerId: shop.id, status: { not: 'custom' } },
        data: { status: 'archived' },
      })
    ).count;
    // Maker replies on reviews and answers in disputes.
    await tx.review.updateMany({
      where: { sellerId: shop.id },
      data: { replyBody: null, repliedAt: null },
    });
    await tx.dispute.updateMany({ where: { sellerId: shop.id }, data: { sellerResponse: null } });
    await tx.shopFollow.deleteMany({ where: { sellerId: shop.id } });
    // Reels: hidden for good, caption and old captions (edit history) gone, product links gone.
    counts.reels = (
      await tx.reel.updateMany({
        where: { sellerId: shop.id, deletedAt: null },
        data: { deletedAt: new Date() },
      })
    ).count;
    // Every reel, including ones deleted earlier: caption and hold reason gone.
    await tx.reel.updateMany({
      where: { sellerId: shop.id },
      data: { caption: '', heldReason: null },
    });
    await tx.reelProduct.deleteMany({ where: { reel: { sellerId: shop.id } } });
    await tx.reelEdit.deleteMany({ where: { reel: { sellerId: shop.id } } });
    // Photos with product dots: hidden for good, words and product links gone.
    await tx.collectionProduct.deleteMany({ where: { collection: { sellerId: shop.id } } });
    await tx.collection.updateMany({
      where: { sellerId: shop.id },
      data: {
        deletedAt: new Date(),
        titleEn: '',
        titleTa: null,
        bodyEn: '',
        bodyTa: null,
        heldReason: null,
      },
    });
    // Festival pre-orders (prompt 27): open windows close (their items were archived above).
    await tx.preorderWindow.updateMany({
      where: { sellerId: shop.id, status: 'open' },
      data: { status: 'closed' },
    });
    // Custom requests (prompt 26): open quotes are withdrawn; report notes cleared.
    await tx.quote.updateMany({
      where: { sellerId: shop.id, status: 'sent' },
      data: { status: 'withdrawn' },
    });
    await tx.customRequestReport.updateMany({
      where: { sellerId: shop.id },
      data: { note: null },
    });
    // Customise this product: nothing new comes in, open requests end, the maker's words go.
    await tx.productCustomise.updateMany({
      where: { product: { sellerId: shop.id } },
      data: { enabled: false, description: null, restrictions: null },
    });
    await tx.customisation.updateMany({
      where: { sellerId: shop.id, status: { in: [...CUSTOMISATION_OPEN] } },
      data: { status: 'declined', expiresAt: null },
    });
    await tx.customisation.updateMany({
      where: { sellerId: shop.id },
      data: { offerNote: null, declineReason: null },
    });
    // The same note inside what was agreed: only the note goes, the order's terms stay.
    await tx.$executeRaw`
      UPDATE order_items i SET customisation = jsonb_set(i.customisation, '{makerNote}', 'null')
      FROM orders o
      WHERE o.id = i.order_id AND o.seller_id = ${shop.id}::uuid
        AND i.customisation->>'makerNote' IS NOT NULL`;
    await tx.$executeRaw`
      UPDATE products SET customisation = jsonb_set(customisation, '{makerNote}', 'null')
      WHERE seller_id = ${shop.id}::uuid AND customisation->>'makerNote' IS NOT NULL`;
    await tx.customisationMessage.updateMany({
      where: { fromBuyer: false, customisation: { sellerId: shop.id } },
      data: { body: '' },
    });
  }

  // ── Content the person wrote.
  counts.messages = (
    await tx.orderMessage.updateMany({
      where: { senderId: userId },
      data: { body: '', redactedAt: new Date() },
    })
  ).count;
  // Shop chat: the person's words and photo ids emptied (the other side's stay); blocks set by or
  // against them (as the buyer, or as the owner of the shop) are removed.
  counts.shop_messages = (
    await tx.shopMessage.updateMany({
      where: { senderId: userId },
      data: { body: '', photoIds: [], redactedAt: new Date() },
    })
  ).count;
  counts.chat_blocks = (
    await tx.chatBlock.deleteMany({ where: { OR: [{ userId }, { seller: { userId } }] } })
  ).count;
  // Reviews stay (they are the maker's earned ratings), anonymised and without photos.
  counts.reviews = (
    await tx.review.updateMany({ where: { buyerId: userId }, data: { photoKeys: [] } })
  ).count;
  counts.reports = (
    await tx.report.updateMany({ where: { reporterId: userId }, data: { details: null } })
  ).count;

  // ── Photos: rows are marked, files are removed after commit (outbox).
  const media = await tx.mediaAsset.findMany({ where: { ownerId: userId }, select: { id: true } });
  await tx.mediaAsset.updateMany({
    where: { ownerId: userId },
    data: { status: 'rejected', rejectReason: 'account_deleted' },
  });
  await tx.productMedia.deleteMany({ where: { mediaId: { in: media.map((m) => m.id) } } });
  counts.media = media.length;

  // ── Personal lists and records with no legal reason to stay.
  counts.addresses = (await tx.address.deleteMany({ where: { userId } })).count;
  counts.sessions = (await tx.session.deleteMany({ where: { userId } })).count;
  await tx.deviceToken.deleteMany({ where: { userId } });
  await tx.savedProduct.deleteMany({ where: { userId } });
  await tx.shopFollow.deleteMany({ where: { userId } });
  // Each reel the person liked loses one like (never below 0), then their likes go.
  const likedReels = await tx.reelLike.findMany({ where: { userId }, select: { reelId: true } });
  if (likedReels.length > 0) {
    await tx.reel.updateMany({
      where: { id: { in: likedReels.map((l) => l.reelId) }, likeCount: { gt: 0 } },
      data: { likeCount: { decrement: 1 } },
    });
  }
  await tx.reelLike.deleteMany({ where: { userId } });
  // Their comments go too, and each reel's count with them.
  const comments = await tx.reelComment.groupBy({
    by: ['reelId'],
    where: { userId, deletedAt: null, moderationStatus: 'live' },
    _count: { _all: true },
  });
  for (const c of comments) {
    await tx.reel.updateMany({
      where: { id: c.reelId, commentCount: { gte: c._count._all } },
      data: { commentCount: { decrement: c._count._all } },
    });
  }
  await tx.reelComment.deleteMany({ where: { userId } });
  await tx.reelWatch.deleteMany({ where: { viewerKey: `u:${userId}` } });
  // WhatsApp login codes sent to the number (normally pruned within 24 hours anyway).
  await tx.otpChallenge.deleteMany({ where: { phone: user.phone } });
  // Custom requests (prompt 26): the words and the point go; open ones are cancelled.
  await tx.customRequest.updateMany({
    where: { buyerId: userId, status: 'open' },
    data: { status: 'cancelled' },
  });
  // Gifts the person received (prompt 28): their name, number and address go from those orders.
  const received = await tx.giftOrder.findMany({
    // Only finished ones: blockers() holds the deletion while a gift is still on its way.
    where: {
      recipientPhoneHash: phoneHash(user.phone),
      order: { status: { notIn: [...OPEN_ORDER_STATUSES] } },
    },
    select: { id: true, orderId: true },
  });
  if (received.length > 0) {
    await tx.giftOrder.updateMany({
      where: { id: { in: received.map((g) => g.id) } },
      data: {
        recipientName: 'Recipient',
        recipientPhone: null,
        cardText: null,
        voiceNoteId: null,
        noteGoneAt: new Date(),
      },
    });
    await tx.order.updateMany({
      where: { id: { in: received.map((g) => g.orderId) } },
      data: { addressSnapshot: Prisma.DbNull },
    });
  }
  counts.gifts_received = received.length;
  // Gifts the person sent (prompt 28): the recipient's details, card and note go.
  // Group order memberships (prompt 29); the orders themselves are kept like any order.
  counts.group_memberships = (await tx.groupOrderMember.deleteMany({ where: { userId } })).count;
  counts.gifts = (
    await tx.giftOrder.updateMany({
      where: { senderId: userId, noteGoneAt: null },
      data: {
        recipientName: 'Recipient',
        recipientPhone: null,
        cardText: null,
        voiceNoteId: null,
        noteGoneAt: new Date(),
      },
    })
  ).count;
  counts.custom_requests = (
    await tx.customRequest.updateMany({
      where: { buyerId: userId },
      data: { text: '', lat: 0, lng: 0 },
    })
  ).count;
  // Customise this product: open requests end; the choices, words and what the order kept of them go.
  await tx.customisation.updateMany({
    where: { buyerId: userId, status: { in: [...CUSTOMISATION_OPEN] } },
    data: { status: 'cancelled', expiresAt: null },
  });
  counts.customisations = (
    await tx.customisation.updateMany({
      where: { buyerId: userId },
      data: { lines: [], note: null, neededBy: null },
    })
  ).count;
  await tx.customisationMessage.updateMany({
    where: { fromBuyer: true, customisation: { buyerId: userId } },
    data: { body: '' },
  });
  await tx.orderItem.updateMany({
    where: { order: { buyerId: userId }, customisation: { not: Prisma.DbNull } },
    data: { customisation: Prisma.DbNull },
  });
  await tx.product.updateMany({
    where: { customForId: userId, customisation: { not: Prisma.DbNull } },
    data: { customisation: Prisma.DbNull },
  });
  await tx.cartItem.deleteMany({ where: { cart: { userId } } });
  await tx.cart.deleteMany({ where: { userId } });
  await tx.idempotencyRecord.deleteMany({ where: { userId } });
  counts.notifications = (await tx.notification.deleteMany({ where: { userId } })).count;
  // Consent records stay: they prove what was agreed and when (no contact details in them).

  // ── The account row stays (orders, the ledger and the audit log point to it), anonymised.
  // The phone and Firebase id are freed, so the same number can sign up as a new person.
  await tx.user.update({
    where: { id: userId },
    data: {
      phone: `deleted:${userId}`,
      firebaseUid: `deleted:${userId}`,
      name: null,
      city: null,
      deletedAt: new Date(),
    },
  });
  return { counts, mediaIds: media.map((m) => m.id) };
}

/** JSON-safe copy: bigint → string, Date → ISO. */
function plain<T = unknown>(value: unknown): T {
  return JSON.parse(
    JSON.stringify(value, (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)),
  );
}

function wrongNumber(): AppError {
  return new AppError(
    'reauth_wrong_number',
    'Please confirm with the phone number of this account.',
    HttpStatus.FORBIDDEN,
  );
}

function reauth(): AppError {
  return new AppError(
    'reauth_required',
    'Please confirm with a new code sent to your phone.',
    HttpStatus.UNAUTHORIZED,
  );
}
