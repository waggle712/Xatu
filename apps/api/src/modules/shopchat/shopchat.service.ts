import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ConversationView,
  maskContacts,
  type OpenConversation,
  SHOP_CHAT_LIMITS,
  type ShopMessage,
  type ShopMessageView,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { MediaService } from '../media/media.service.js';
import { type ChatShop, ProfilesService } from '../profiles/profiles.service.js';
import { ReelVisibility } from '../reels/reel-visibility.js';

const INBOX_PAGE = 30;
const MESSAGE_PAGE = 100;
const STAFF_MESSAGES = 200;
const PREVIEW_CHARS = 80;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IST_OFFSET_MS = 5.5 * 60 * 60_000;

type Role = 'buyer' | 'seller';
type ConversationRow = Prisma.ShopConversationGetPayload<{
  include: { buyer: { select: { name: true; deletedAt: true } } };
}>;

/**
 * Pre-order chat between a buyer and a shop. Owns shop_conversations, shop_messages and
 * chat_blocks. Only the buyer starts a conversation; the shop's owner only replies. Text people
 * write is masked (phones, UPI ids, emails, payment and WhatsApp links) BEFORE it is stored and
 * never goes to push, SMS, analytics or the outbox: those carry ids only. Anyone who is not in a
 * conversation gets "not found".
 */
@Injectable()
export class ShopChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfilesService,
    private readonly media: MediaService,
    private readonly catalog: CatalogService,
    private readonly reels: ReelVisibility,
  ) {}

  async open(buyerId: string, input: OpenConversation): Promise<ConversationView> {
    const shop = await this.profiles.chatShopByHandle(input.shopHandle);
    if (!shop) throw new AppError('shop_not_found', 'This shop is not available.', 404);
    if (shop.ownerUserId === buyerId) {
      throw new AppError(
        'cannot_message_own_shop',
        'You cannot message your own shop.',
        HttpStatus.BAD_REQUEST,
      );
    }
    // A product or reel the chat is "about" must be one of this shop's buyer-visible ones.
    if (input.context?.type === 'product') {
      const owner = await this.catalog.publicProductSellerId(input.context.id, buyerId);
      if (owner !== shop.id) {
        throw new AppError(
          'invalid_context',
          'That product is not from this shop.',
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    if (input.context?.type === 'reel') {
      if ((await this.reels.visibleReelSellerId(input.context.id)) !== shop.id) {
        throw new AppError(
          'invalid_context',
          'That reel is not from this shop.',
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    const include = { buyer: { select: { name: true, deletedAt: true } } } as const;
    const key = { buyerId_sellerId: { buyerId, sellerId: shop.id } };
    let row: ConversationRow | null = await this.prisma.shopConversation.findUnique({
      where: key,
      include,
    });
    if (!row) {
      // Only newly created conversations count towards the daily limit (IST midnight).
      const created = await this.prisma.shopConversation.count({
        where: { buyerId, createdAt: { gte: istMidnight() } },
      });
      if (created >= SHOP_CHAT_LIMITS.newConversationsPerDay) {
        throw new AppError(
          'conversation_daily_limit',
          'You have started enough new chats for today. Try again tomorrow.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      try {
        row = await this.prisma.shopConversation.create({
          data: {
            buyerId,
            sellerId: shop.id,
            contextType: input.context?.type ?? null,
            contextId: input.context?.id ?? null,
            sourceReelId: input.context?.type === 'reel' ? input.context.id : null,
            lastMessageAt: new Date(),
          },
          include,
        });
      } catch (e) {
        // A parallel open won the race: return that one.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
        row = await this.prisma.shopConversation.findUniqueOrThrow({ where: key, include });
      }
    }
    // Reopening about something else moves the conversation's context (the first reel stays).
    const ctx = input.context;
    // Only for a chat that could still send: a blocked buyer or an unavailable shop changes nothing.
    if (
      ctx &&
      (row.contextType !== ctx.type || row.contextId !== ctx.id) &&
      shop.isPublic &&
      !(await this.isBlocked(shop.id, buyerId))
    ) {
      row = await this.prisma.shopConversation.update({
        where: { id: row.id },
        data: { contextType: ctx.type, contextId: ctx.id },
        include,
      });
    }
    return (await this.views([row], 'buyer', new Map([[shop.id, shop]])))[0]!;
  }

  async list(
    userId: string,
    role: Role,
    cursor?: string,
  ): Promise<{ items: ConversationView[]; next: string | null }> {
    const where: Prisma.ShopConversationWhereInput =
      role === 'buyer' ? { buyerId: userId } : { seller: { userId }, messages: { some: {} } };
    const after = parseCursor(cursor);
    const rows = await this.prisma.shopConversation.findMany({
      where: after
        ? {
            AND: [
              where,
              {
                OR: [
                  { lastMessageAt: { lt: after.at } },
                  { lastMessageAt: after.at, id: { lt: after.id } },
                ],
              },
            ],
          }
        : where,
      orderBy: [{ lastMessageAt: 'desc' }, { id: 'desc' }],
      take: INBOX_PAGE + 1,
      include: { buyer: { select: { name: true, deletedAt: true } } },
    });
    const page = rows.slice(0, INBOX_PAGE);
    const last = page[page.length - 1];
    const next =
      rows.length > INBOX_PAGE && last?.lastMessageAt
        ? Buffer.from(`${last.lastMessageAt.getTime()}_${last.id}`).toString('base64url')
        : null;
    const shops = await this.profiles.chatShops([...new Set(page.map((r) => r.sellerId))]);
    return { items: await this.views(page, role, shops), next };
  }

  async messages(
    userId: string,
    conversationId: string,
    before?: string,
  ): Promise<{ items: ShopMessageView[]; conversation: ConversationView }> {
    const { conv, role, shop } = await this.access(userId, conversationId);
    const rows = await this.prisma.shopMessage.findMany({
      where: { conversationId, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: 'desc' }, // uuid v7: time ordered
      take: MESSAGE_PAGE,
    });
    // Read state is set before the view is built so unread comes back as 0.
    const now = new Date();
    await this.prisma.shopConversation.update({
      where: { id: conversationId },
      data: role === 'buyer' ? { buyerLastReadAt: now } : { sellerLastReadAt: now },
      select: { id: true },
    });
    const fresh = {
      ...conv,
      ...(role === 'buyer' ? { buyerLastReadAt: now } : { sellerLastReadAt: now }),
    };
    const [conversation] = await this.views([fresh], role, new Map([[shop.id, shop]]));
    return {
      items: await Promise.all(rows.reverse().map((m) => this.messageView(m))),
      conversation: conversation!,
    };
  }

  async send(userId: string, conversationId: string, input: ShopMessage): Promise<ShopMessageView> {
    const { conv, role, shop } = await this.access(userId, conversationId);
    if (await this.isBlocked(conv.sellerId, conv.buyerId)) {
      throw new AppError('chat_blocked', 'This chat is blocked.', HttpStatus.FORBIDDEN);
    }
    if (role === 'seller') {
      // The shop only replies: it can't start talking to a buyer who has not written.
      const buyerWrote = await this.prisma.shopMessage.count({
        where: { conversationId, senderRole: 'buyer' },
      });
      if (buyerWrote === 0) {
        throw new AppError(
          'chat_not_started',
          'The buyer has not written yet.',
          HttpStatus.FORBIDDEN,
        );
      }
    }
    if (!shop.isPublic) {
      throw new AppError(
        'shop_unavailable',
        'This shop is not taking messages right now.',
        HttpStatus.CONFLICT,
      );
    }
    const photoIds = [...new Set(input.photoIds ?? [])];
    if (photoIds.length > 0 && !(await this.media.ownsReady(userId, photoIds, 'chat_photo'))) {
      throw new AppError(
        'invalid_media',
        'Use your own finished chat photos.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const body = maskContacts(input.body ?? '');
    const recipientId = role === 'buyer' ? shop.ownerUserId : conv.buyerId;
    const now = new Date();
    const row = await this.prisma.$transaction(async (tx) => {
      const m = await tx.shopMessage.create({
        data: { conversationId, senderId: userId, senderRole: role, body, photoIds },
      });
      await tx.shopConversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: m.createdAt,
          ...(role === 'buyer' ? { buyerLastReadAt: now } : { sellerLastReadAt: now }),
        },
        select: { id: true },
      });
      // Notifications pick this up; the text itself never goes to push or SMS.
      await tx.outboxEvent.create({
        data: {
          topic: 'shop_chat.message',
          aggregateId: conversationId,
          payload: { conversationId, messageId: m.id, recipientId, shopId: shop.id },
        },
      });
      return m;
    });
    return this.messageView(row);
  }

  /** Sets only this side's flag; the other side's block or mute is untouched. */
  async block(userId: string, conversationId: string): Promise<void> {
    const { conv, role } = await this.access(userId, conversationId);
    const flag = role === 'seller' ? { blockedBySeller: true } : { blockedByBuyer: true };
    await this.prisma.chatBlock.upsert({
      where: { sellerId_userId: { sellerId: conv.sellerId, userId: conv.buyerId } },
      create: { sellerId: conv.sellerId, userId: conv.buyerId, ...flag },
      update: flag,
    });
  }

  /** Clears only this side's flag; the row goes when neither side has one set. */
  async unblock(userId: string, conversationId: string): Promise<void> {
    const { conv, role } = await this.access(userId, conversationId);
    const where = { sellerId: conv.sellerId, userId: conv.buyerId };
    await this.prisma.$transaction(async (tx) => {
      await tx.chatBlock.updateMany({
        where,
        data: role === 'seller' ? { blockedBySeller: false } : { blockedByBuyer: false },
      });
      await tx.chatBlock.deleteMany({
        where: { ...where, blockedBySeller: false, blockedByBuyer: false },
      });
    });
  }

  /** How many conversations started from this reel (for the reels plan). */
  forReel(reelId: string): Promise<number> {
    return this.prisma.shopConversation.count({ where: { sourceReelId: reelId } });
  }

  /** Conversations started from each of these reels, in one query (reels with none are 0). */
  async countsForReels(reelIds: string[]): Promise<Map<string, number>> {
    const out = new Map(reelIds.map((id) => [id, 0]));
    if (reelIds.length === 0) return out;
    const rows = await this.prisma.shopConversation.groupBy({
      by: ['sourceReelId'],
      where: { sourceReelId: { in: reelIds } },
      _count: { _all: true },
    });
    for (const r of rows) if (r.sourceReelId) out.set(r.sourceReelId, r._count._all);
    return out;
  }

  /** Whether this person is the buyer or the shop's owner of the conversation (for reports). */
  async isParticipant(userId: string, conversationId: string): Promise<boolean> {
    try {
      await this.access(userId, conversationId);
      return true;
    } catch (e) {
      // Only "not in this conversation" is a no; a database or other failure must not look like one.
      if (e instanceof AppError && e.code === 'conversation_not_found') return false;
      throw e;
    }
  }

  /**
   * What staff see when they open a reported conversation (the whole thread, newest 200 messages,
   * oldest first). Read-only: never marks anything read. The caller audits the view.
   */
  async forStaff(
    conversationId: string,
  ): Promise<{ conversation: ConversationView; messages: ShopMessageView[] }> {
    const conv = await this.prisma.shopConversation.findUnique({
      where: { id: conversationId },
      include: { buyer: { select: { name: true, deletedAt: true } } },
    });
    const shop = conv ? (await this.profiles.chatShops([conv.sellerId])).get(conv.sellerId) : null;
    if (!conv || !shop) {
      throw new AppError(
        'conversation_not_found',
        'This conversation is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    const rows = await this.prisma.shopMessage.findMany({
      where: { conversationId },
      orderBy: { id: 'desc' },
      take: STAFF_MESSAGES,
    });
    const [conversation] = await this.views([conv], 'seller', new Map([[shop.id, shop]]));
    return {
      conversation: conversation!,
      messages: await Promise.all(rows.reverse().map((m) => this.messageView(m))),
    };
  }

  /**
   * For the push of a new message: the shop's name, and whether the recipient has blocked the
   * sender (a shop that blocked the buyer, or a buyer who muted the shop) so nothing is sent.
   * Null when the conversation or shop is gone.
   */
  async pushTarget(
    conversationId: string,
    recipientId: string,
  ): Promise<{ shopName: string; recipientRole: Role; recipientBlocked: boolean } | null> {
    const conv = await this.prisma.shopConversation.findUnique({
      where: { id: conversationId },
      select: { buyerId: true, sellerId: true },
    });
    const shop = conv ? (await this.profiles.chatShops([conv.sellerId])).get(conv.sellerId) : null;
    if (!conv || !shop) return null;
    const recipientRole: Role | null =
      recipientId === conv.buyerId ? 'buyer' : recipientId === shop.ownerUserId ? 'seller' : null;
    if (!recipientRole) return null;
    const block = await this.prisma.chatBlock.findUnique({
      where: { sellerId_userId: { sellerId: conv.sellerId, userId: conv.buyerId } },
      select: { blockedBySeller: true, blockedByBuyer: true },
    });
    return {
      shopName: shop.businessName,
      recipientRole,
      recipientBlocked:
        recipientRole === 'seller' ? !!block?.blockedBySeller : !!block?.blockedByBuyer,
    };
  }

  // ───────────────────────────── private ─────────────────────────────

  /** The buyer or the shop's owner; anyone else gets "not found". */
  private async access(userId: string, conversationId: string) {
    const conv = await this.prisma.shopConversation.findUnique({
      where: { id: conversationId },
      include: { buyer: { select: { name: true, deletedAt: true } } },
    });
    const shop = conv ? (await this.profiles.chatShops([conv.sellerId])).get(conv.sellerId) : null;
    const role: Role | null =
      !conv || !shop
        ? null
        : conv.buyerId === userId
          ? 'buyer'
          : shop.ownerUserId === userId
            ? 'seller'
            : null;
    if (!conv || !shop || !role) {
      throw new AppError(
        'conversation_not_found',
        'This conversation is not available.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { conv, role, shop };
  }

  private async isBlocked(sellerId: string, buyerId: string): Promise<boolean> {
    return (await this.prisma.chatBlock.count({ where: { sellerId, userId: buyerId } })) > 0;
  }

  private async views(
    rows: ConversationRow[],
    role: Role,
    shops: Map<string, ChatShop>,
  ): Promise<ConversationView[]> {
    if (rows.length === 0) return [];
    const covers = await this.media.imagesFor(
      [...shops.values()].flatMap((s) => (s.coverMediaId ? [s.coverMediaId] : [])),
    );
    const blocks = await this.prisma.chatBlock.findMany({
      where: { OR: rows.map((r) => ({ sellerId: r.sellerId, userId: r.buyerId })) },
      select: { sellerId: true, userId: true, blockedBySeller: true, blockedByBuyer: true },
    });
    const blocked = new Set(blocks.map((b) => `${b.sellerId}:${b.userId}`));
    const mine = new Set(
      blocks
        .filter((b) => (role === 'seller' ? b.blockedBySeller : b.blockedByBuyer))
        .map((b) => `${b.sellerId}:${b.userId}`),
    );
    const out: ConversationView[] = [];
    for (const r of rows) {
      const shop = shops.get(r.sellerId);
      if (!shop) continue;
      const readAt = role === 'buyer' ? r.buyerLastReadAt : r.sellerLastReadAt;
      const [unread, last] = await Promise.all([
        this.prisma.shopMessage.count({
          where: {
            conversationId: r.id,
            senderRole: role === 'buyer' ? 'seller' : 'buyer',
            ...(readAt ? { createdAt: { gt: readAt } } : {}),
          },
        }),
        this.prisma.shopMessage.findFirst({
          where: { conversationId: r.id },
          orderBy: { id: 'desc' },
        }),
      ]);
      const isBlocked = blocked.has(`${r.sellerId}:${r.buyerId}`);
      out.push({
        id: r.id,
        shop: {
          handle: shop.handle,
          businessName: shop.businessName,
          coverUrl: (shop.coverMediaId && covers.get(shop.coverMediaId)?.urls.card) || null,
        },
        buyer: {
          displayName: r.buyer.deletedAt ? null : (r.buyer.name ?? null),
          deleted: r.buyer.deletedAt !== null,
        },
        me: role,
        lastMessage: last
          ? {
              preview: preview(last),
              kind: !last.body && last.photoIds.length > 0 && !last.redactedAt ? 'photo' : 'text',
              at: last.createdAt.toISOString(),
            }
          : null,
        unread,
        blocked: isBlocked,
        blockedByMe: mine.has(`${r.sellerId}:${r.buyerId}`),
        canSend: !isBlocked && shop.isPublic,
        context:
          r.contextType === 'product' || r.contextType === 'reel'
            ? r.contextId
              ? { type: r.contextType, id: r.contextId }
              : null
            : null,
      });
    }
    return out;
  }

  private async messageView(m: {
    id: string;
    senderRole: string;
    body: string;
    photoIds: string[];
    redactedAt: Date | null;
    createdAt: Date;
  }): Promise<ShopMessageView> {
    const removed = m.redactedAt !== null;
    return {
      id: m.id,
      from: m.senderRole as Role,
      body: removed ? '' : m.body,
      photos: removed ? [] : await this.media.privateImages(m.photoIds),
      ...(removed ? { removed: true as const } : {}),
      createdAt: m.createdAt.toISOString(),
    };
  }
}

function preview(m: { body: string; photoIds: string[]; redactedAt: Date | null }): string {
  if (m.redactedAt) return '';
  if (!m.body) return '';
  return m.body.length > PREVIEW_CHARS ? `${m.body.slice(0, PREVIEW_CHARS)}…` : m.body;
}

/** Midnight today in IST, as a UTC instant. */
export function istMidnight(now = Date.now()): Date {
  const day = 24 * 60 * 60_000;
  return new Date(Math.floor((now + IST_OFFSET_MS) / day) * day - IST_OFFSET_MS);
}

function parseCursor(cursor?: string): { at: Date; id: string } | null {
  if (!cursor) return null;
  const [ms, id] = Buffer.from(cursor, 'base64url').toString().split('_');
  const t = Number(ms);
  const at = new Date(t);
  if (!ms || !id || !UUID.test(id) || !Number.isFinite(t) || Number.isNaN(at.getTime())) {
    throw new AppError('invalid_cursor', 'Invalid page cursor.', HttpStatus.BAD_REQUEST);
  }
  return { at, id };
}
