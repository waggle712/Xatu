import { HttpStatus, Injectable } from '@nestjs/common';
import { CHAT_OPEN_DAYS_AFTER_END, type ChatMessage, maskContacts } from '@xatu/shared';
import { AnalyticsService } from '../../analytics/analytics.service.js';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrdersService } from '../orders/orders.service.js';

/** Chat only on paid orders (makers never see unpaid ones). */
const CHAT_STATUSES = new Set([
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'completed',
  'cancelled_by_buyer',
  'cancelled_by_seller',
  'in_dispute',
  'refunded',
  'partially_refunded',
]);
const PAGE = 200;

/**
 * Order chat between the buyer and the maker. Owns order_messages. Phone numbers, UPI ids,
 * emails and WhatsApp links are masked BEFORE storing (so the order stays on Xatu and the trust
 * team never handles them). Open while the order runs and for 7 days after it ends. Learns who
 * is on an order only through OrdersService.
 */
@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly analytics: AnalyticsService,
  ) {}

  async list(
    userId: string,
    orderId: string,
  ): Promise<{ items: ChatMessage[]; open: boolean; me: 'buyer' | 'seller'; code: string }> {
    const { open, role, code } = await this.access(userId, orderId);
    const rows = await this.prisma.orderMessage.findMany({
      where: { orderId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE,
    });
    return { items: rows.reverse().map(toView), open, me: role, code };
  }

  async send(userId: string, orderId: string, body: string): Promise<ChatMessage> {
    const { role, open, recipientId } = await this.access(userId, orderId);
    if (!open) {
      throw new AppError('chat_closed', 'This chat has closed.', HttpStatus.CONFLICT);
    }
    const masked = maskContacts(body);
    const row = await this.prisma.$transaction(async (tx) => {
      const m = await tx.orderMessage.create({
        data: { orderId, senderId: userId, senderRole: role, body: masked },
      });
      if (recipientId) {
        // Notifications pick this up; the text itself is never sent to push or SMS.
        await tx.outboxEvent.create({
          data: {
            topic: 'chat.message',
            aggregateId: orderId,
            payload: { orderId, messageId: m.id, from: role, recipientId },
          },
        });
      }
      return m;
    });
    this.analytics.capture(userId, 'chat_message_sent', {
      order_id: orderId,
      from: role,
      masked: masked !== body,
    });
    return toView(row);
  }

  /** The buyer or the shop's owner, on a paid order; anyone else gets "not found". */
  private async access(userId: string, orderId: string) {
    const p = await this.orders.participants(orderId);
    const role = !p
      ? null
      : p.buyerId === userId
        ? ('buyer' as const)
        : p.sellerUserId === userId
          ? ('seller' as const)
          : null;
    // A group order's chat opens with the close, when the maker gets it (prompt 29).
    if (!p || !role || !p.wasPlaced || !p.makerSees || !CHAT_STATUSES.has(p.status)) {
      throw new AppError('order_not_found', 'This order is not available.', HttpStatus.NOT_FOUND);
    }
    const open =
      !p.endedAt || Date.now() - p.endedAt.getTime() < CHAT_OPEN_DAYS_AFTER_END * 24 * 60 * 60_000;
    return {
      role,
      open,
      code: p.code,
      recipientId: role === 'buyer' ? p.sellerUserId : p.buyerId,
    };
  }
}

function toView(m: {
  id: string;
  senderRole: string;
  body: string;
  redactedAt?: Date | null;
  createdAt: Date;
}): ChatMessage {
  return {
    id: m.id,
    from: m.senderRole as ChatMessage['from'],
    body: m.body,
    ...(m.redactedAt ? { removed: true } : {}),
    createdAt: m.createdAt.toISOString(),
  };
}
