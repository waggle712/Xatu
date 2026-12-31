import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  afterQuietHours,
  CRITICAL_TEMPLATES,
  formatPaise,
  istDay,
  MARKETING_PUSH_PER_DAY,
  MARKETING_PUSH_PER_MAKER_PER_DAY,
  NOTIFICATION_TEMPLATES,
  type NotificationTemplate,
  type NotificationView,
  renderNotification,
} from '@xatu/shared';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { paiseToNumber } from '../../common/money.js';
import { env } from '../../config/env.js';
import { Prisma } from '../../generated/prisma/client.js';
import type { OutboxMessage } from '../../outbox/outbox.relay.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { FlagsService } from '../flags/flags.service.js';
import { IdentityService } from '../identity/identity.service.js';
import { allows } from '../privacy/consents.js';
import { OrdersService } from '../orders/orders.service.js';
import { ShopChatService } from '../shopchat/shopchat.service.js';
import { PUSH_PROVIDER, type PushProvider, SMS_PROVIDER, type SmsProvider } from './providers.js';

const MAX_ATTEMPTS = 5;
/** e.g. "Fri, 9:00 pm": the weekday matters, orders placed from 18:00 have until tomorrow. */
const IST_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export type MarketingResult =
  | { status: 'queued'; notificationId: string; sendAt: Date }
  | {
      status: 'skipped';
      reason: 'no_consent' | 'campaigns_stopped' | 'daily_cap' | 'maker_cap' | 'duplicate';
    };

interface Planned {
  userId: string;
  template: NotificationTemplate;
  params: Record<string, string>;
  /** Where a tap goes (ids only, never message text). */
  data?: { conversationId: string };
}

/**
 * Notifications: the in-app inbox, push (Expo) and SMS fallback for critical notices. Owns
 * notifications and notification_deliveries.
 *
 * Two separate steps, so a provider outage can never touch an order or a payment:
 * 1. Outbox handlers only WRITE rows (one notification per event, user and template: dedupe
 *    key) and queue a delivery. They read orders through OrdersService and change nothing there.
 * 2. A BullMQ job SENDS each delivery, with retries. Failures stay in notification_deliveries.
 * Texts never contain a pickup code, chat text or personal data (lock screens).
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly prisma: PrismaService,
    private readonly identity: IdentityService,
    private readonly orders: OrdersService,
    private readonly shopChat: ShopChatService,
    private readonly flags: FlagsService,
    @Inject(PUSH_PROVIDER) private readonly push: PushProvider,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.notifications, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    // Picks up deliveries whose job was lost (Redis restart): the claim makes repeats harmless.
    await this.queue.upsertJobScheduler('sweep', { every: 60_000 }, { name: 'sweep' });
    this.worker = new Worker(
      QUEUES.notifications,
      async (job) => {
        if (job.name === 'sweep') return this.sweep();
        return this.deliver(job.data.deliveryId as string);
      },
      { connection: bullConnection(), concurrency: 10 },
    );
    this.worker.on('failed', (job, err) => {
      if ((job?.attemptsMade ?? 0) >= MAX_ATTEMPTS) Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }

  // ───────────────────────────── 1. From the outbox ─────────────────────────────

  /**
   * Outbox handler. Writes rows only; safe to run twice (dedupe key). Never throws: the same
   * outbox row also feeds money handlers (ledger, refunds), and a notification problem must not
   * hold them up. Problems go to Sentry instead.
   */
  async onEvent(m: OutboxMessage): Promise<void> {
    try {
      for (const n of await this.plan(m)) {
        await this.record(
          `${m.id}:${n.userId}:${n.template}`,
          n,
          m.payload.orderId as string | undefined,
        );
      }
    } catch (err) {
      this.logger.error(`Notification for ${m.topic} ${m.id} not recorded: ${String(err)}`);
      Sentry.captureException(err, { extra: { outboxId: m.id, topic: m.topic } });
    }
  }

  private async plan(m: OutboxMessage): Promise<Planned[]> {
    if (m.topic === 'shop_chat.message') return this.planShopChat(m);
    if (m.topic === 'reel.reviewed') {
      const userId = m.payload.recipientId as string | undefined;
      const template =
        m.payload.status === 'live' ? 'reel_approved_for_seller' : 'reel_held_for_seller';
      return userId ? [{ userId, template, params: {} }] : [];
    }
    if (m.topic === 'shop.decided') {
      const { recipientId, decision } = m.payload as { recipientId?: string; decision?: string };
      const template = `shop_${decision}_for_seller`;
      return recipientId && template in NOTIFICATION_TEMPLATES
        ? [{ userId: recipientId, template: template as NotificationTemplate, params: {} }]
        : [];
    }
    const orderId = (m.payload.orderId as string | undefined) ?? m.aggregateId;
    const p = await this.orders.participants(orderId);
    if (!p) return [];
    const total = formatPaise(paiseToNumber(p.totalPaise));
    const base = { code: p.code, shop: p.businessName };
    // A group's orders reach the maker only at the close (prompt 29): nothing before, about any
    // of them (new, cancelled, refunded).
    const seller = (template: NotificationTemplate, params: Record<string, string>): Planned[] =>
      p.sellerUserId && p.makerSees ? [{ userId: p.sellerUserId, template, params }] : [];
    const buyer = (template: NotificationTemplate, params: Record<string, string>): Planned[] => [
      { userId: p.buyerId, template, params },
    ];
    switch (m.topic) {
      case 'order.placed':
        // Customised pieces were approved before payment: nothing to accept, start making.
        if (p.approved) return seller('customise_paid_for_seller', { code: p.code, total });
        // A group's orders are announced once, at the close (prompt 29).
        return p.respondBy && !p.groupOrderId
          ? seller('order_new_for_seller', {
              code: p.code,
              total,
              time: IST_TIME.format(p.respondBy),
            })
          : [];
      case 'order.seller_reminder':
        return p.status === 'placed' && p.respondBy
          ? seller('order_reminder_for_seller', {
              code: p.code,
              time: IST_TIME.format(p.respondBy),
            })
          : [];
      case 'order.accepted':
        return buyer('order_accepted_for_buyer', base);
      case 'order.preparing':
        return p.approved ? buyer('customise_started_for_buyer', base) : [];
      case 'order.ready_for_pickup':
        return buyer('order_ready_for_buyer', base);
      case 'order.out_for_delivery':
        return buyer('order_out_for_delivery_for_buyer', base);
      case 'order.cancelled_by_seller':
        return [
          // Before accepting it's a rejection; after, the maker couldn't complete it.
          ...(m.payload.from === 'placed'
            ? buyer('order_rejected_for_buyer', { code: p.code })
            : buyer('order_cancelled_by_seller_for_buyer', base)),
          ...(m.payload.actor === 'system'
            ? seller('order_auto_cancelled_for_seller', { code: p.code })
            : []),
        ];
      case 'order.cancelled_by_buyer':
        // Makers never saw unpaid orders, so only a paid one is news to them.
        return m.payload.from === 'placed'
          ? seller('order_cancelled_by_buyer_for_seller', { code: p.code })
          : [];
      case 'order.completed':
        // A dispute closed with no refund isn't a new handover.
        return m.payload.from === 'in_dispute'
          ? []
          : seller('order_completed_for_seller', { code: p.code });
      case 'payment.refunded':
        return buyer('refund_processed_for_buyer', {
          code: p.code,
          amount: formatPaise(Number(m.payload.amountPaise)),
        });
      case 'dispute.opened':
        return seller('dispute_opened_for_seller', {
          code: p.code,
          time: IST_TIME.format(new Date(String(m.payload.respondBy))),
        });
      case 'dispute.decided':
        return [
          ...(m.payload.decision === 'refund'
            ? buyer('dispute_refund_for_buyer', {
                code: p.code,
                amount: formatPaise(Number(m.payload.amountPaise)),
              })
            : buyer('dispute_no_refund_for_buyer', { code: p.code })),
          ...seller('dispute_decided_for_seller', { code: p.code }),
        ];
      case 'chat.message': {
        const to = m.payload.recipientId as string | undefined;
        return to && (to === p.buyerId || to === p.sellerUserId)
          ? [{ userId: to, template: 'chat_message', params: { code: p.code } }]
          : [];
      }
      default:
        return [];
    }
  }

  /** One push to the recipient: the shop's name only, never the text. Nothing to a blocker. */
  private async planShopChat(m: OutboxMessage): Promise<Planned[]> {
    const conversationId = m.payload.conversationId as string | undefined;
    const recipientId = m.payload.recipientId as string | undefined;
    if (!conversationId || !recipientId) return [];
    const target = await this.shopChat.pushTarget(conversationId, recipientId);
    if (!target || target.recipientBlocked) return [];
    return [
      {
        userId: recipientId,
        template:
          target.recipientRole === 'seller' ? 'shop_chat_message_seller' : 'shop_chat_message',
        params: target.recipientRole === 'seller' ? {} : { shop: target.shopName },
        data: { conversationId },
      },
    ];
  }

  private async record(dedupeKey: string, n: Planned, orderId: string | undefined): Promise<void> {
    // Fails loudly on a missing param here, not later at send time.
    renderNotification(n.template, 'en', n.params);
    let deliveryId: string;
    try {
      deliveryId = await this.prisma.$transaction(async (tx) => {
        const row = await tx.notification.create({
          data: {
            userId: n.userId,
            template: n.template,
            params: n.params,
            ...(n.data ? { data: n.data } : {}),
            orderId: orderId ?? null,
            dedupeKey,
          },
        });
        const d = await tx.notificationDelivery.create({
          data: { notificationId: row.id, channel: 'push' },
        });
        return d.id;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return;
      throw err;
    }
    await this.enqueue(deliveryId);
  }

  /**
   * THE way a marketing push is sent (prompts 24–25). Checks, in order: the push_campaigns kill
   * switch, marketing_push consent, at most 1 per maker and 3 in all per buyer each IST day
   * (counted under a per-buyer lock, so two events can't both take the last place), and quiet
   * hours (9 pm–7 am IST: it waits until 7 am). It also lands in the inbox. `expiresAt` drops it
   * if it is still waiting by then (a batch that closed overnight).
   */
  async sendMarketing(input: {
    userId: string;
    sellerId: string;
    template: NotificationTemplate;
    params: Record<string, string>;
    data: { productId?: string; batchId?: string; expiresAt?: string };
    dedupeKey: string;
    now?: Date;
  }): Promise<MarketingResult> {
    const now = input.now ?? new Date();
    if (!(await this.flags.notKilled('push_campaigns'))) {
      return { status: 'skipped', reason: 'campaigns_stopped' };
    }
    if (!(await allows(this.prisma, input.userId, 'marketing_push'))) {
      return { status: 'skipped', reason: 'no_consent' };
    }
    renderNotification(input.template, 'en', input.params);
    const sendAt = afterQuietHours(now);
    // Caps count the IST day the push goes out on.
    const day = istDay(sendAt);
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`marketing:${input.userId}`}))`;
        const sent = await tx.notification.findMany({
          where: {
            userId: input.userId,
            kind: 'marketing',
            deliveries: {
              some: {
                OR: [
                  { notBefore: { gte: day.start, lt: day.end } },
                  { notBefore: null, createdAt: { gte: day.start, lt: day.end } },
                ],
              },
            },
          },
          select: { sellerId: true },
        });
        if (
          sent.filter((n) => n.sellerId === input.sellerId).length >=
          MARKETING_PUSH_PER_MAKER_PER_DAY
        ) {
          return { status: 'skipped', reason: 'maker_cap' } as const;
        }
        if (sent.length >= MARKETING_PUSH_PER_DAY) {
          return { status: 'skipped', reason: 'daily_cap' } as const;
        }
        const row = await tx.notification.create({
          data: {
            userId: input.userId,
            template: input.template,
            params: input.params,
            kind: 'marketing',
            sellerId: input.sellerId,
            data: input.data,
            dedupeKey: input.dedupeKey,
          },
        });
        const d = await tx.notificationDelivery.create({
          data: { notificationId: row.id, channel: 'push', notBefore: sendAt },
        });
        return { status: 'queued', notificationId: row.id, sendAt, deliveryId: d.id } as const;
      });
      if (result.status === 'queued') {
        await this.enqueue(result.deliveryId, Math.max(0, sendAt.getTime() - Date.now()));
        return { status: 'queued', notificationId: result.notificationId, sendAt };
      }
      return result;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        return { status: 'skipped', reason: 'duplicate' };
      }
      throw err;
    }
  }

  /**
   * A notice about the person's own account or shop that isn't urgent (seller nudges, prompt
   * 25): no marketing consent needed, but it waits out quiet hours. One per dedupe key.
   */
  /**
   * A text message to a number that may not have an account (a gift's recipient, prompt 28).
   * Transactional, at the sender's request; the caller checks the feature and the purpose.
   */
  async sendText(phone: string, text: string): Promise<void> {
    await this.sms.send(phone, text);
  }

  async sendService(input: {
    userId: string;
    template: NotificationTemplate;
    params: Record<string, string>;
    dedupeKey: string;
    data?: { productId?: string; requestId?: string };
    now?: Date;
  }): Promise<boolean> {
    renderNotification(input.template, 'en', input.params);
    const sendAt = afterQuietHours(input.now ?? new Date());
    try {
      const deliveryId = await this.prisma.$transaction(async (tx) => {
        const row = await tx.notification.create({
          data: {
            userId: input.userId,
            template: input.template,
            params: input.params,
            data: input.data ?? Prisma.JsonNull,
            dedupeKey: input.dedupeKey,
          },
        });
        const d = await tx.notificationDelivery.create({
          data: { notificationId: row.id, channel: 'push', notBefore: sendAt },
        });
        return d.id;
      });
      await this.enqueue(deliveryId, Math.max(0, sendAt.getTime() - Date.now()));
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false;
      throw err;
    }
  }

  private async enqueue(deliveryId: string, delayMs = 0): Promise<void> {
    if (!this.queue) return; // no workers in this process (API container, tests)
    try {
      await this.queue.add(
        'deliver',
        { deliveryId },
        {
          // One job per delivery: while it exists (waiting, retrying or kept after finishing),
          // adding it again does nothing, so the sweep can never start a second sender.
          jobId: deliveryId,
          ...(delayMs > 0 ? { delay: delayMs } : {}),
          attempts: MAX_ATTEMPTS,
          backoff: { type: 'exponential', delay: 30_000 },
          removeOnComplete: 1000,
          removeOnFail: 1000,
        },
      );
    } catch (err) {
      // Redis down: the sweep picks it up later. Never a reason to fail the caller.
      this.logger.warn(`Could not queue notification delivery: ${String(err)}`);
    }
  }

  private async sweep(): Promise<number> {
    // A runner that died mid-send leaves its claim behind: after 2 minutes it is sendable again.
    await this.prisma.notificationDelivery.updateMany({
      where: { status: 'sending', updatedAt: { lte: new Date(Date.now() - 2 * 60_000) } },
      data: { status: 'pending' },
    });
    const stale = await this.prisma.notificationDelivery.findMany({
      where: {
        status: 'pending',
        updatedAt: { lte: new Date(Date.now() - 2 * 60_000) },
        OR: [{ notBefore: null }, { notBefore: { lte: new Date() } }],
      },
      select: { id: true },
      take: 500,
    });
    for (const d of stale) await this.enqueue(d.id);
    return stale.length;
  }

  // ───────────────────────────── 2. Sending ─────────────────────────────

  /**
   * Sends one delivery. Claims it first by moving it from `pending` to `sending` (with the attempt
   * counter as a compare-and-set), so a second runner that arrives mid-send finds it taken and
   * never sends it again. Throws on a provider failure so BullMQ retries with backoff; after 5 tries it is
   * `failed`. Push that can't reach the phone falls back to SMS for critical templates.
   */
  async deliver(deliveryId: string): Promise<void> {
    const d = await this.prisma.notificationDelivery.findUnique({
      where: { id: deliveryId },
      include: { notification: true },
    });
    if (!d || d.status !== 'pending') return;
    // Waiting out quiet hours (a sweep or an early retry got here first): not yet.
    if (d.notBefore && d.notBefore > new Date()) return;
    if (d.notification.kind === 'marketing') {
      const data = (d.notification.data ?? {}) as { expiresAt?: string };
      if (data.expiresAt && new Date(data.expiresAt) <= new Date()) {
        return this.finish(d.id, 'skipped', 'expired');
      }
      if (!(await this.flags.notKilled('push_campaigns'))) {
        return this.finish(d.id, 'skipped', 'campaigns stopped');
      }
      if (!(await allows(this.prisma, d.notification.userId, 'marketing_push'))) {
        return this.finish(d.id, 'skipped', 'consent withdrawn');
      }
    }
    const claimed = await this.prisma.notificationDelivery.updateMany({
      where: { id: d.id, status: 'pending', attempts: d.attempts },
      data: { status: 'sending', attempts: d.attempts + 1 },
    });
    if (claimed.count !== 1) return;
    const attempt = d.attempts + 1;
    const n = d.notification;
    const template = n.template as NotificationTemplate;
    const contact = await this.identity.contact(n.userId);
    if (!contact) return this.finish(d.id, 'skipped', 'no user');
    const text = renderNotification(template, contact.language, n.params as Record<string, string>);

    try {
      if (d.channel === 'sms') {
        await this.sms.send(contact.phone, `${text.title}: ${text.body}`);
        return this.finish(d.id, 'sent');
      }
      const tokens = await this.identity.pushTokensFor(n.userId);
      if (tokens.length === 0) {
        await this.finish(d.id, 'skipped', 'no push token');
        return this.fallBackToSms(n.id, template);
      }
      const results = await this.push.send(
        tokens.map((to) => ({
          to,
          title: text.title,
          body: text.body,
          // The template tells the app where a tap goes (the buyer's or the maker's order).
          data: {
            notificationId: n.id,
            template: n.template,
            ...(n.orderId ? { orderId: n.orderId } : {}),
            ...tapData(n.data),
          },
        })),
      );
      for (const [i, r] of results.entries()) {
        if (!r.ok && r.deadToken) await this.identity.dropPushToken(tokens[i]!);
      }
      if (results.some((r) => r.ok)) return this.finish(d.id, 'sent');
      if (results.every((r) => !r.ok && r.deadToken)) {
        await this.finish(d.id, 'skipped', 'DeviceNotRegistered');
        return this.fallBackToSms(n.id, template);
      }
      throw new Error(results.map((r) => (r.ok ? 'ok' : r.error)).join(','));
    } catch (err) {
      const message = String(err instanceof Error ? err.message : err).slice(0, 500);
      const final = attempt >= MAX_ATTEMPTS;
      await this.prisma.notificationDelivery.update({
        where: { id: d.id },
        // Not final: back to pending so the retry can claim it again.
        data: { lastError: message, status: final ? 'failed' : 'pending' },
      });
      if (final) {
        if (d.channel === 'push') await this.fallBackToSms(n.id, template);
        return;
      }
      throw err;
    }
  }

  private async finish(id: string, status: 'sent' | 'skipped', note?: string): Promise<void> {
    await this.prisma.notificationDelivery.update({
      where: { id },
      data: { status, sentAt: status === 'sent' ? new Date() : null, lastError: note ?? null },
    });
  }

  private async fallBackToSms(notificationId: string, template: NotificationTemplate) {
    if (!CRITICAL_TEMPLATES.has(template)) return;
    try {
      const d = await this.prisma.notificationDelivery.create({
        data: { notificationId, channel: 'sms' },
      });
      await this.enqueue(d.id);
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err;
    }
  }

  /**
   * Tests and one-off scripts: sends everything pending now, without waiting for retry backoff,
   * until nothing is pending (a delivery a worker is sending right now is waited for). Never throws.
   */
  async sendPendingNow(timeoutMs = 10_000): Promise<void> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const pending = await this.prisma.notificationDelivery.findMany({
        where: { status: { in: ['pending', 'sending'] } },
        select: { id: true, status: true },
        orderBy: { createdAt: 'asc' },
      });
      if (pending.length === 0) return;
      for (const { id, status } of pending) {
        if (status === 'pending') await this.deliver(id).catch(() => undefined);
      }
      await new Promise((r) => setTimeout(r, 25));
    }
  }

  // ───────────────────────────── Inbox ─────────────────────────────

  async inbox(userId: string): Promise<{ items: NotificationView[]; unread: number }> {
    const [rows, unread, contact] = await Promise.all([
      this.prisma.notification.findMany({
        // A notice still waiting out quiet hours isn't in the inbox yet.
        where: {
          userId,
          deliveries: { none: { notBefore: { gt: new Date() } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
      }),
      this.prisma.notification.count({
        where: {
          userId,
          readAt: null,
          deliveries: { none: { notBefore: { gt: new Date() } } },
        },
      }),
      this.identity.contact(userId),
    ]);
    const lang = contact?.language ?? 'ta';
    return {
      unread,
      items: rows.map((r) => {
        const t = renderNotification(
          r.template as NotificationTemplate,
          lang,
          r.params as Record<string, string>,
        );
        return {
          id: r.id,
          template: r.template,
          title: t.title,
          body: t.body,
          orderId: r.orderId,
          productId: (r.data as { productId?: string } | null)?.productId ?? null,
          requestId: (r.data as { requestId?: string } | null)?.requestId ?? null,
          conversationId: (r.data as { conversationId?: string } | null)?.conversationId ?? null,
          read: r.readAt !== null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  }

  /** Only the owner's own notifications (anyone else's id just matches nothing). */
  async markRead(userId: string, id: string | 'all'): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(id === 'all' ? {} : { id }) },
      data: { readAt: new Date() },
    });
  }
}

/** Push payload: where a tap goes (product, batch or custom request). */
function tapData(data: unknown): Record<string, string> {
  const d = (data ?? {}) as {
    productId?: string;
    batchId?: string;
    requestId?: string;
    conversationId?: string;
  };
  return {
    ...(d.productId ? { productId: d.productId } : {}),
    ...(d.batchId ? { batchId: d.batchId } : {}),
    ...(d.requestId ? { requestId: d.requestId } : {}),
    ...(d.conversationId ? { conversationId: d.conversationId } : {}),
  };
}
