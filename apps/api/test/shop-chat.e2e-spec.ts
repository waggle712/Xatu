import type { INestApplication } from '@nestjs/common';
import { NOTIFICATION_TEMPLATES } from '@xatu/shared';
import request from 'supertest';
import { FlagsService } from '../src/modules/flags/flags.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { OutboxRelay } from '../src/outbox/outbox.relay.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  clearRateLimits,
  createTestApp,
  type FakePush,
  signInNewUser,
  staffSession,
} from './support/app.js';
import { relayPaused } from './support/relay.js';
import { readyPhoto } from './support/media.js';

// Pre-order buyer <-> shop chat (shop_chat flag).
describe('Shop chat (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let push: FakePush;
  let categoryId: string;
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  let n = 0;

  async function setFlag(enabled: boolean) {
    await prisma.featureFlag.upsert({
      where: { key: 'shop_chat' },
      create: {
        key: 'shop_chat',
        enabled,
        rolloutPercent: 100,
        reason: 'e2e test',
        updatedById: crypto.randomUUID(),
      },
      update: { enabled, rolloutPercent: 100 },
    });
    app.get(FlagsService).invalidate();
  }

  beforeAll(async () => {
    ({ app, push } = await createTestApp());
    prisma = app.get(PrismaService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    categoryId = c.id;
    await setFlag(true);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({ where: { key: 'shop_chat' } });
    await app.close();
  });

  async function shop(status: 'active' | 'paused' | 'suspended' = 'active') {
    const owner = await signInNewUser(app);
    n += 1;
    const created = await http()
      .post('/sellers')
      .set(auth(owner.token))
      .send({
        businessName: `Chat Maker ${n}`,
        handle: `chat_${Date.now().toString(36)}${n}`,
        categoryId,
      })
      .expect(201);
    await prisma.sellerProfile.update({
      where: { id: created.body.id },
      data: { status, areaName: 'Woraiyur', city: 'Trichy' },
    });
    return { ...owner, id: created.body.id as string, handle: created.body.handle as string };
  }

  const open = (token: string, shopHandle: string) =>
    http().post('/conversations').set(auth(token)).send({ shopHandle });
  const send = (token: string, id: string, body: object) =>
    http().post(`/conversations/${id}/messages`).set(auth(token)).send(body);

  async function product(sellerId: string) {
    n += 1;
    return prisma.product.create({
      data: {
        sellerId,
        categoryId,
        title: `Chat pot ${n}`,
        status: 'active',
        moderationStatus: 'live',
        publishedAt: new Date(),
        fulfilmentModes: ['pickup'],
        variants: { create: { pricePaise: 45_000n, stock: 5 } },
      },
    });
  }

  it('opens one conversation per buyer and shop (double open returns same id)', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const a = await open(buyer.token, s.handle).expect(200);
    const b = await open(buyer.token, s.handle).expect(200);
    expect(b.body.id).toBe(a.body.id);
    expect(a.body).toMatchObject({ me: 'buyer', canSend: true, blocked: false, unread: 0 });
    expect(a.body.shop.handle).toBe(s.handle);
    expect(await prisma.shopConversation.count({ where: { buyerId: buyer.userId } })).toBe(1);
  });

  it('buyer sends, seller lists inbox with unread 1, reading sets unread 0', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    // An empty conversation is not in the shop's inbox yet.
    const empty = await http().get('/conversations?role=seller').set(auth(s.token)).expect(200);
    expect(empty.body.items).toHaveLength(0);
    await send(buyer.token, conv.id, { body: 'Can you make 20 diyas by Friday?' }).expect(201);
    const inbox = await http().get('/conversations?role=seller').set(auth(s.token)).expect(200);
    expect(inbox.body.items).toHaveLength(1);
    expect(inbox.body.items[0]).toMatchObject({ id: conv.id, unread: 1, me: 'seller' });
    expect(inbox.body.items[0].lastMessage.preview).toContain('20 diyas');
    expect(inbox.body.items[0].lastMessage.kind).toBe('text');
    expect(inbox.body.items[0].buyer).toMatchObject({ deleted: false });
    const msgs = await http()
      .get(`/conversations/${conv.id}/messages`)
      .set(auth(s.token))
      .expect(200);
    expect(msgs.body.items).toHaveLength(1);
    expect(msgs.body.items[0]).toMatchObject({ from: 'buyer', photos: [] });
    const after = await http().get('/conversations?role=seller').set(auth(s.token)).expect(200);
    expect(after.body.items[0].unread).toBe(0);
    // The seller replies; the buyer sees 1 unread.
    await send(s.token, conv.id, { body: 'Yes, 20 is fine.' }).expect(201);
    const mine = await http().get('/conversations?role=buyer').set(auth(buyer.token)).expect(200);
    expect(mine.body.items[0]).toMatchObject({ id: conv.id, unread: 1 });
  });

  it('masks a phone number before storing', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    const res = await send(buyer.token, conv.id, { body: 'Call me on 9844123456 please' }).expect(
      201,
    );
    expect(res.body.body).not.toContain('9844123456');
    const row = await prisma.shopMessage.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(row.body).not.toContain('9844123456');
  });

  describe('a message sent again after a lost answer', () => {
    const sendWith = (token: string, id: string, key: string, body: object) =>
      http()
        .post(`/conversations/${id}/messages`)
        .set(auth(token))
        .set('Idempotency-Key', key)
        .send(body);

    it('is stored and announced once, and answered with the first message', async () => {
      const s = await shop();
      const buyer = await signInNewUser(app);
      const conv = (await open(buyer.token, s.handle).expect(200)).body;
      const key = crypto.randomUUID();
      const first = await sendWith(buyer.token, conv.id, key, { body: 'Is it ready?' }).expect(201);
      const again = await sendWith(buyer.token, conv.id, key, { body: 'Is it ready?' }).expect(201);
      expect(again.body).toEqual(first.body);
      expect(await prisma.shopMessage.count({ where: { conversationId: conv.id } })).toBe(1);
      expect(
        await prisma.outboxEvent.count({
          where: { topic: 'shop_chat.message', aggregateId: conv.id },
        }),
      ).toBe(1);
    });

    it('two different messages with the same words are both stored', async () => {
      const s = await shop();
      const buyer = await signInNewUser(app);
      const conv = (await open(buyer.token, s.handle).expect(200)).body;
      await sendWith(buyer.token, conv.id, crypto.randomUUID(), { body: 'Hello?' }).expect(201);
      await sendWith(buyer.token, conv.id, crypto.randomUUID(), { body: 'Hello?' }).expect(201);
      expect(await prisma.shopMessage.count({ where: { conversationId: conv.id } })).toBe(2);
    });

    it("someone else using the same key can't read or repeat it", async () => {
      const s = await shop();
      const buyer = await signInNewUser(app);
      const conv = (await open(buyer.token, s.handle).expect(200)).body;
      const key = crypto.randomUUID();
      await sendWith(buyer.token, conv.id, key, { body: 'Private question' }).expect(201);
      const stranger = await signInNewUser(app);
      const res = await sendWith(stranger.token, conv.id, key, { body: 'Private question' });
      expect(res.status).toBe(404);
      expect(JSON.stringify(res.body)).not.toContain('Private question');
    });

    it('an older app without a key can still send', async () => {
      const s = await shop();
      const buyer = await signInNewUser(app);
      const conv = (await open(buyer.token, s.handle).expect(200)).body;
      await send(buyer.token, conv.id, { body: 'Old app' }).expect(201);
      expect(await prisma.shopMessage.count({ where: { conversationId: conv.id } })).toBe(1);
    });
  });

  it('outbox payload has ids only', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    const res = await send(buyer.token, conv.id, { body: 'Hello there' }).expect(201);
    const ev = await prisma.outboxEvent.findFirstOrThrow({
      where: { topic: 'shop_chat.message', aggregateId: conv.id },
    });
    const payload = ev.payload as Record<string, string>;
    expect(Object.keys(payload).sort()).toEqual([
      'conversationId',
      'messageId',
      'recipientId',
      'shopId',
    ]);
    expect(payload).toEqual({
      conversationId: conv.id,
      messageId: res.body.id,
      recipientId: s.userId,
      shopId: s.id,
    });
  });

  it('stranger gets 404 conversation_not_found on list and send', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const stranger = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    const l = await http()
      .get(`/conversations/${conv.id}/messages`)
      .set(auth(stranger.token))
      .expect(404);
    expect(l.body.error?.code ?? l.body.code).toBe('conversation_not_found');
    const m = await send(stranger.token, conv.id, { body: 'hi' }).expect(404);
    expect(m.body.error?.code ?? m.body.code).toBe('conversation_not_found');
    await http().post(`/conversations/${conv.id}/block`).set(auth(stranger.token)).expect(404);
  });

  it('seller cannot open a conversation', async () => {
    const s = await shop();
    const res = await open(s.token, s.handle).expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('cannot_message_own_shop');
  });

  it('a shop buyers cannot see is shop_not_found', async () => {
    const s = await shop('suspended');
    const buyer = await signInNewUser(app);
    const res = await open(buyer.token, s.handle).expect(404);
    expect(res.body.error?.code ?? res.body.code).toBe('shop_not_found');
  });

  it('blocked buyer gets 403 chat_blocked; after unblock, send works', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'first' }).expect(201);
    await http().post(`/conversations/${conv.id}/block`).set(auth(s.token)).expect(204);
    const blocked = await send(buyer.token, conv.id, { body: 'second' }).expect(403);
    expect(blocked.body.error?.code ?? blocked.body.code).toBe('chat_blocked');
    await send(s.token, conv.id, { body: 'reply' }).expect(403);
    const view = await http()
      .get(`/conversations/${conv.id}/messages`)
      .set(auth(buyer.token))
      .expect(200);
    expect(view.body.conversation).toMatchObject({
      blocked: true,
      blockedByMe: false,
      canSend: false,
    });
    const sellerView = await http()
      .get(`/conversations/${conv.id}/messages`)
      .set(auth(s.token))
      .expect(200);
    expect(sellerView.body.conversation).toMatchObject({ blocked: true, blockedByMe: true });
    // The buyer cannot lift the shop's block.
    await http().delete(`/conversations/${conv.id}/block`).set(auth(buyer.token)).expect(204);
    await send(buyer.token, conv.id, { body: 'third' }).expect(403);
    await http().delete(`/conversations/${conv.id}/block`).set(auth(s.token)).expect(204);
    await send(buyer.token, conv.id, { body: 'fourth' }).expect(201);
    // A buyer can mute a shop too.
    await http().post(`/conversations/${conv.id}/block`).set(auth(buyer.token)).expect(204);
    await send(s.token, conv.id, { body: 'hello?' }).expect(403);
  });

  it("a buyer cannot lift the shop's block by muting then unmuting", async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await http().post(`/conversations/${conv.id}/block`).set(auth(s.token)).expect(204);
    await http().post(`/conversations/${conv.id}/block`).set(auth(buyer.token)).expect(204);
    await http().delete(`/conversations/${conv.id}/block`).set(auth(buyer.token)).expect(204);
    const res = await send(buyer.token, conv.id, { body: 'still there?' }).expect(403);
    expect(res.body.error?.code ?? res.body.code).toBe('chat_blocked');
  });

  it("a shop's unblock does not lift the buyer's mute (and the reverse); both lifted -> send works", async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    const block = (t: string) => http().post(`/conversations/${conv.id}/block`).set(auth(t));
    const unblock = (t: string) => http().delete(`/conversations/${conv.id}/block`).set(auth(t));
    // Buyer mutes, shop blocks, shop unblocks: the mute still holds.
    await block(buyer.token).expect(204);
    await block(s.token).expect(204);
    await unblock(s.token).expect(204);
    await send(s.token, conv.id, { body: 'hello?' }).expect(403);
    await send(buyer.token, conv.id, { body: 'hi' }).expect(403);
    // Shop blocks again, buyer unmutes: the block still holds.
    await block(s.token).expect(204);
    await unblock(buyer.token).expect(204);
    await send(buyer.token, conv.id, { body: 'hi' }).expect(403);
    // Both lifted: the row is gone and sending works.
    await unblock(s.token).expect(204);
    expect(await prisma.chatBlock.count({ where: { sellerId: s.id } })).toBe(0);
    await send(buyer.token, conv.id, { body: 'hi again' }).expect(201);
  });

  it('suspended shop -> 409 shop_unavailable, history still readable', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'before' }).expect(201);
    await prisma.sellerProfile.update({ where: { id: s.id }, data: { status: 'suspended' } });
    const res = await send(buyer.token, conv.id, { body: 'after' }).expect(409);
    expect(res.body.error?.code ?? res.body.code).toBe('shop_unavailable');
    const hist = await http()
      .get(`/conversations/${conv.id}/messages`)
      .set(auth(buyer.token))
      .expect(200);
    expect(hist.body.items).toHaveLength(1);
    expect(hist.body.conversation.canSend).toBe(false);
  });

  it('11th new conversation in a day -> 429; reopening never counts', async () => {
    const buyer = await signInNewUser(app);
    const shops = [];
    for (let i = 0; i < 11; i++) {
      await clearRateLimits(app);
      shops.push(await shop());
    }
    await clearRateLimits(app);
    for (let i = 0; i < 10; i++) await open(buyer.token, shops[i]!.handle).expect(200);
    const res = await open(buyer.token, shops[10]!.handle).expect(429);
    expect(res.body.error?.code ?? res.body.code).toBe('conversation_daily_limit');
    await open(buyer.token, shops[0]!.handle).expect(200);
  });

  it("photo must be sender's ready chat_photo", async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    const theirs = await readyPhoto(app, s.token, 'chat_photo');
    const res = await send(buyer.token, conv.id, { photoIds: [theirs] }).expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('invalid_media');
    const wrongPurpose = await readyPhoto(app, buyer.token, 'product_photo');
    await send(buyer.token, conv.id, { photoIds: [wrongPurpose] }).expect(400);
    const mine = await readyPhoto(app, buyer.token, 'chat_photo');
    const ok = await send(buyer.token, conv.id, { photoIds: [mine, mine] }).expect(201);
    expect(ok.body.photos).toHaveLength(1);
    expect(ok.body.photos[0].urls.full).toContain('http');
    const seen = await http()
      .get(`/conversations/${conv.id}/messages`)
      .set(auth(s.token))
      .expect(200);
    expect(seen.body.items[0].photos).toHaveLength(1);
  });

  // ───────────────────────────── Push, reports, staff view ─────────────────────────────

  async function deliver() {
    await app.get(OutboxRelay).drain();
    await app.get(NotificationsService).sendPendingNow();
  }
  const pushToken = async (token: string) => {
    const t = `ExponentPushToken[${crypto.randomUUID().replaceAll('-', '')}]`;
    await http()
      .put('/me/push-token')
      .set(auth(token))
      .send({ token: t, platform: 'android' })
      .expect(204);
    return t;
  };
  async function staffToken() {
    const u = await signInNewUser(app);
    await prisma.staffMember.create({ data: { userId: u.userId, role: 'support' } });
    return { ...u, admin: await staffSession(app, u.token) };
  }
  const report = (token: string, id: string) =>
    http()
      .post('/reports')
      .set(auth(token))
      .send({ target: { type: 'conversation', id }, reason: 'offensive' });

  it('shop_chat.message -> one notification to the recipient, never the text', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const sellerPush = await pushToken(s.token);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'Is the blue jug available' }).expect(201);
    await deliver();
    const rows = await prisma.notification.findMany({
      where: { userId: s.userId },
    });
    // The shop's owner gets the seller wording, which does not carry the shop's name.
    expect(rows).toHaveLength(1);
    expect(rows[0]!.template).toBe('shop_chat_message_seller');
    expect(rows[0]!.params).toEqual({});
    expect(await prisma.notification.count({ where: { userId: buyer.userId } })).toBe(0);
    const sent = push.sent.filter((m) => m.to === sellerPush);
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent)).not.toContain('blue jug');
    expect(sent[0]!.data).toMatchObject({
      template: 'shop_chat_message_seller',
      conversationId: conv.id,
    });
    const sellerTitles = [
      NOTIFICATION_TEMPLATES.shop_chat_message_seller.en.title,
      NOTIFICATION_TEMPLATES.shop_chat_message_seller.ta.title,
    ];
    expect(sellerTitles).toContain(sent[0]!.title);

    // The buyer's reply push names the shop and uses the buyer template.
    const buyerPush = await pushToken(buyer.token);
    await send(s.token, conv.id, { body: 'Yes, it is' }).expect(201);
    await deliver();
    const buyerRows = await prisma.notification.findMany({ where: { userId: buyer.userId } });
    expect(buyerRows).toHaveLength(1);
    expect(buyerRows[0]!.template).toBe('shop_chat_message');
    expect(buyerRows[0]!.params).toEqual({ shop: `Chat Maker ${n}` });
    const buyerSent = push.sent.filter((m) => m.to === buyerPush);
    expect(buyerSent).toHaveLength(1);
    expect(buyerSent[0]!.data).toMatchObject({ template: 'shop_chat_message' });
    expect(buyerSent[0]!.title).toContain('Chat Maker');

    // The in-app inbox carries the conversation id so a tap opens the right chat.
    const inbox = await http().get('/me/notifications').set(auth(s.token)).expect(200);
    expect(inbox.body.items[0]).toMatchObject({
      template: 'shop_chat_message_seller',
      conversationId: conv.id,
    });
  });

  it('a push being sent is not sent again by a second runner', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const sellerPush = await pushToken(s.token);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'Is it ready' }).expect(201);
    await app.get(OutboxRelay).drain();
    const delivery = await prisma.notificationDelivery.findFirstOrThrow({
      where: { notification: { userId: s.userId } },
    });
    // The background worker sends it first: let that finish, then put it back to pending so
    // only this test's two runners race for it (its BullMQ job is kept, so it won't run again).
    await vi.waitFor(
      async () => {
        const row = await prisma.notificationDelivery.findUniqueOrThrow({
          where: { id: delivery.id },
        });
        expect(row.status).toBe('sent');
      },
      { timeout: 5_000 },
    );
    await prisma.notificationDelivery.update({
      where: { id: delivery.id },
      data: { status: 'pending', attempts: 0, sentAt: null },
    });
    const pushesBefore = push.sent.filter((m) => m.to === sellerPush).length;
    const notifications = app.get(NotificationsService);
    let release!: () => void;
    push.gate = new Promise((r) => (release = r));
    try {
      // The first runner claims it and waits inside the push call.
      const first = notifications.deliver(delivery.id);
      await new Promise((r) => setTimeout(r, 50));
      // A second runner (BullMQ retry, the sweep, sendPendingNow) arrives meanwhile.
      const second = notifications.deliver(delivery.id);
      await new Promise((r) => setTimeout(r, 50));
      release();
      await Promise.all([first, second]);
    } finally {
      push.gate = null;
    }
    expect(push.sent.filter((m) => m.to === sellerPush)).toHaveLength(pushesBefore + 1);
    const after = await prisma.notificationDelivery.findUniqueOrThrow({
      where: { id: delivery.id },
    });
    expect(after.status).toBe('sent');
    expect(after.attempts).toBe(1);
  });

  it('no notification to a recipient who has blocked the sender', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    // The shop blocks the buyer after the buyer's message is sent but before it is delivered.
    await relayPaused(app, async () => {
      await send(buyer.token, conv.id, { body: 'hello' }).expect(201);
      await http().post(`/conversations/${conv.id}/block`).set(auth(s.token)).expect(204);
    });
    await deliver();
    expect(await prisma.notification.count({ where: { userId: s.userId } })).toBe(0);
    // And a buyer who muted the shop hears nothing about the shop's reply.
    const s2 = await shop();
    const conv2 = (await open(buyer.token, s2.handle).expect(200)).body;
    await relayPaused(app, async () => {
      await send(buyer.token, conv2.id, { body: 'hi' }).expect(201);
      await send(s2.token, conv2.id, { body: 'reply' }).expect(201);
      await http().post(`/conversations/${conv2.id}/block`).set(auth(buyer.token)).expect(204);
    });
    await deliver();
    expect(
      await prisma.notification.count({
        where: { userId: buyer.userId, template: 'shop_chat_message' },
      }),
    ).toBe(0);
  });

  it('reopening with another context moves the context; the first reel stays', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const p1 = await product(s.id);
    const p2 = await product(s.id);
    const owner = await prisma.sellerProfile.findUniqueOrThrow({
      where: { id: s.id },
      select: { userId: true },
    });
    const media = (purpose: 'reel_video' | 'reel_cover') =>
      prisma.mediaAsset.create({
        data: {
          ownerId: owner.userId,
          purpose,
          status: 'ready',
          uploadKey: `up-${crypto.randomUUID()}`,
          declaredType: purpose === 'reel_video' ? 'video/mp4' : 'image/jpeg',
          declaredBytes: 1000,
        },
      });
    const { id: reel } = await prisma.reel.create({
      data: {
        sellerId: s.id,
        videoMediaId: (await media('reel_video')).id,
        coverMediaId: (await media('reel_cover')).id,
        durationMs: 15000,
      },
    });
    const a = await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'reel', id: reel } })
      .expect(200);
    expect(a.body.context).toEqual({ type: 'reel', id: reel });
    const b = await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: p1.id } })
      .expect(200);
    expect(b.body.id).toBe(a.body.id);
    expect(b.body.context).toEqual({ type: 'product', id: p1.id });
    const c = await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: p2.id } })
      .expect(200);
    expect(c.body.context).toEqual({ type: 'product', id: p2.id });
    // Opening without a context leaves it as it is.
    const d = await open(buyer.token, s.handle).expect(200);
    expect(d.body.context).toEqual({ type: 'product', id: p2.id });
    const row = await prisma.shopConversation.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(row.sourceReelId).toBe(reel);
  });

  it('a reel context must be a visible reel of that shop, else 400 invalid_context', async () => {
    const s = await shop();
    const other = await shop();
    const buyer = await signInNewUser(app);
    const reelOf = async (sellerId: string, moderationStatus: 'live' | 'held' = 'live') => {
      const ownerId = (await prisma.sellerProfile.findUniqueOrThrow({ where: { id: sellerId } }))
        .userId;
      const media = (purpose: 'reel_video' | 'reel_cover') =>
        prisma.mediaAsset.create({
          data: {
            ownerId,
            purpose,
            status: 'ready',
            uploadKey: `up-${crypto.randomUUID()}`,
            declaredType: purpose === 'reel_video' ? 'video/mp4' : 'image/jpeg',
            declaredBytes: 1000,
          },
        });
      return (
        await prisma.reel.create({
          data: {
            sellerId,
            videoMediaId: (await media('reel_video')).id,
            coverMediaId: (await media('reel_cover')).id,
            durationMs: 15000,
            moderationStatus,
          },
        })
      ).id;
    };
    const openAbout = (id: string) =>
      http()
        .post('/conversations')
        .set(auth(buyer.token))
        .send({ shopHandle: s.handle, context: { type: 'reel', id } });
    for (const id of [await reelOf(other.id), await reelOf(s.id, 'held'), crypto.randomUUID()]) {
      const res = await openAbout(id).expect(400);
      expect(res.body.error?.code ?? res.body.code).toBe('invalid_context');
    }
    expect(await prisma.shopConversation.count({ where: { buyerId: buyer.userId } })).toBe(0);
    const own = await reelOf(s.id);
    const ok = await openAbout(own).expect(200);
    const row = await prisma.shopConversation.findUniqueOrThrow({ where: { id: ok.body.id } });
    expect(row.sourceReelId).toBe(own);
  });

  it('a blocked buyer reopening with a new context leaves the context unchanged', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const p1 = await product(s.id);
    const p2 = await product(s.id);
    const a = await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: p1.id } })
      .expect(200);
    await http().post(`/conversations/${a.body.id}/block`).set(auth(s.token)).expect(204);
    const b = await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: p2.id } })
      .expect(200);
    expect(b.body.context).toEqual({ type: 'product', id: p1.id });
    const row = await prisma.shopConversation.findUniqueOrThrow({ where: { id: a.body.id } });
    expect(row.contextId).toBe(p1.id);
  });

  it("a product context must be one of the shop's own products", async () => {
    const s = await shop();
    const other = await shop();
    const buyer = await signInNewUser(app);
    const foreign = await product(other.id);
    const res = await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: foreign.id } })
      .expect(400);
    expect(res.body.error?.code ?? res.body.code).toBe('invalid_context');
    await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: crypto.randomUUID() } })
      .expect(400);
    expect(await prisma.shopConversation.count({ where: { buyerId: buyer.userId } })).toBe(0);
    const own = await product(s.id);
    await http()
      .post('/conversations')
      .set(auth(buyer.token))
      .send({ shopHandle: s.handle, context: { type: 'product', id: own.id } })
      .expect(200);
  });

  it('the shop cannot post before the buyer has written', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    const res = await send(s.token, conv.id, { body: 'Hello!' }).expect(403);
    expect(res.body.error?.code ?? res.body.code).toBe('chat_not_started');
    expect(await prisma.shopMessage.count({ where: { conversationId: conv.id } })).toBe(0);
    await send(buyer.token, conv.id, { body: 'Hi' }).expect(201);
    await send(s.token, conv.id, { body: 'Hello!' }).expect(201);
  });

  it('a malformed inbox cursor is 400 invalid_cursor, never 500', async () => {
    const s = await shop();
    const b64 = (v: string) => Buffer.from(v).toString('base64url');
    for (const cursor of [
      b64('abc_not-a-uuid'),
      b64(`1700000000000_not-a-uuid`),
      b64(`99999999999999999_${crypto.randomUUID()}`),
      b64(`nope_${crypto.randomUUID()}`),
      'garbage',
    ]) {
      const res = await http()
        .get(`/conversations?role=seller&cursor=${cursor}`)
        .set(auth(s.token))
        .expect(400);
      expect(res.body.error?.code ?? res.body.code).toBe('invalid_cursor');
    }
  });

  it('buyer reports a conversation -> it is in the staff queue; staff reads it with an audit row', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'first words' }).expect(201);
    await send(s.token, conv.id, { body: 'second words' }).expect(201);
    const rep = await report(buyer.token, conv.id).expect(201);
    const stranger = await signInNewUser(app);
    await report(stranger.token, conv.id).expect(404);

    const staff = await staffToken();
    const queue = await http().get('/admin/reports').set(auth(staff.admin)).expect(200);
    expect(queue.body.items.find((i: { id: string }) => i.id === rep.body.id)).toMatchObject({
      targetType: 'conversation',
      targetId: conv.id,
      // Which shop, never what was said: the words are only behind the audited page.
      target: { title: expect.stringMatching(/^Chat with ./), detail: null, photoUrl: null },
    });
    expect(JSON.stringify(queue.body)).not.toContain('first words');
    await http()
      .get(`/admin/reports/${rep.body.id}/conversation`)
      .set(auth(buyer.token))
      .expect(401);

    const view = await http()
      .get(`/admin/reports/${rep.body.id}/conversation`)
      .set(auth(staff.admin))
      .expect(200);
    expect(view.body.conversation.id).toBe(conv.id);
    expect(view.body.messages.map((m: { body: string }) => m.body)).toEqual([
      'first words',
      'second words',
    ]);
    const audits = await prisma.adminAuditLog.findMany({
      where: { action: 'conversation.viewed', targetId: conv.id },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ adminId: staff.userId, reason: rep.body.id });
    expect(JSON.stringify(audits)).not.toContain('first words');
    // Reading it as staff never marks it read for either side.
    const mine = await http().get('/conversations?role=buyer').set(auth(buyer.token)).expect(200);
    expect(mine.body.items[0].unread).toBe(1);
  });

  it('staff opening an id that is not a conversation report -> 404, no audit', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'hello' }).expect(201);
    const staff = await staffToken();
    await http().get(`/admin/reports/${conv.id}/conversation`).set(auth(staff.admin)).expect(404);
    // A report on something else is no way in either.
    const other = await report(buyer.token, conv.id).expect(201);
    await prisma.report.update({ where: { id: other.body.id }, data: { targetType: 'seller' } });
    await http()
      .get(`/admin/reports/${other.body.id}/conversation`)
      .set(auth(staff.admin))
      .expect(404);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: 'conversation.viewed', targetId: conv.id },
      }),
    ).toBe(0);
  });

  it('a shop reporting a buyer is never counted as a report against the shop', async () => {
    const s = await shop();
    const buyer = await signInNewUser(app);
    const conv = (await open(buyer.token, s.handle).expect(200)).body;
    await send(buyer.token, conv.id, { body: 'rude words' }).expect(201);
    const byShop = await report(s.token, conv.id).expect(201);
    const byBuyer = await report(buyer.token, conv.id).expect(201);
    const payload = async (reportId: string) =>
      (
        await prisma.outboxEvent.findFirstOrThrow({
          where: { topic: 'report.created', payload: { path: ['reportId'], equals: reportId } },
        })
      ).payload as Record<string, unknown>;
    expect((await payload(byShop.body.id)).sellerId).toBeNull();
    expect((await payload(byBuyer.body.id)).sellerId).toBe(s.id);
  });

  it('flag off -> 404 feature_off', async () => {
    const buyer = await signInNewUser(app);
    await setFlag(false);
    try {
      const res = await http().get('/conversations').set(auth(buyer.token)).expect(404);
      expect(res.body.error?.code ?? res.body.code).toBe('feature_off');
      await http()
        .post('/conversations')
        .set(auth(buyer.token))
        .send({ shopHandle: 'x' })
        .expect(404);
    } finally {
      await setFlag(true);
    }
  });
});
