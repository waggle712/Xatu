import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FlagsService } from '../src/modules/flags/flags.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp, signInNewUser } from './support/app.js';
import { readyPhoto } from './support/media.js';

// Pre-order buyer <-> shop chat (shop_chat flag).
describe('Shop chat (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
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
    ({ app } = await createTestApp());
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
    expect(view.body.conversation).toMatchObject({ blocked: true, canSend: false });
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
