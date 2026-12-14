import type { INestApplication } from '@nestjs/common';
import { GroupOrdersService } from '../src/modules/orders/group-orders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { flows } from './support/flows.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 29: Order Together. MONEY: every member pays for their own ordinary order; the group
// only decides when the maker sees them, and refunds use the ordinary cancel paths.
describe('Order Together (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let groups: GroupOrdersService;
  let f: ReturnType<typeof flows>;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    groups = app.get(GroupOrdersService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    f = flows(app, razorpay, c.id);
  });
  beforeEach(async () => {
    await clearRateLimits(app);
    await prisma.featureFlag.deleteMany();
    await f.setFlag('group_orders', true);
  });
  afterAll(async () => {
    await prisma.featureFlag.deleteMany();
    await app.close();
  });

  type U = { token: string; userId: string };

  /** A maker with a ₹200 product (20 in stock), and an organiser's open group, closing in 1 h. */
  async function group() {
    const m = await f.shop();
    const p = await prisma.product.update({
      where: { id: (await f.product(m, 20_000n)).id },
      data: { variants: { updateMany: { where: {}, data: { stock: 20 } } } },
      include: { variants: true },
    });
    const organiser = await f.user();
    const closesAt = new Date(Date.now() + 3_600_000).toISOString();
    const slots = await f
      .http()
      .get(`/group-orders/slots?shop=${m.handle}&closesAt=${encodeURIComponent(closesAt)}`)
      .set(f.auth(organiser.token))
      .expect(200);
    expect(slots.body.length).toBeGreaterThan(0);
    // Pickup is at least 2 hours after the close.
    expect(new Date(slots.body[0].start).getTime()).toBeGreaterThanOrEqual(
      Date.parse(closesAt) + 2 * 3_600_000,
    );
    const g = await f
      .http()
      .post('/group-orders')
      .set(f.auth(organiser.token))
      .set(f.key())
      .send({
        shopHandle: m.handle,
        title: 'Office Pongal order',
        closesAt,
        pickupSlotStart: slots.body[0].start,
      })
      .expect(201);
    return {
      m,
      variantId: p.variants[0]!.id,
      organiser,
      id: g.body.id as string,
      token: g.body.token as string,
      slot: slots.body[0].start as string,
      view: g.body,
    };
  }

  async function join(token: string, u?: U) {
    const member = u ?? (await f.user());
    await f.http().post(`/group-orders/${token}/join`).set(f.auth(member.token)).expect(200);
    return member;
  }

  /** The member's bag of `qty` and checkout into the group (unpaid). */
  async function order(g: Awaited<ReturnType<typeof group>>, member: U, qty = 1) {
    await f
      .http()
      .put(`/cart/items/${g.variantId}`)
      .set(f.auth(member.token))
      .send({ quantity: qty, replaceCart: true })
      .expect(200);
    return f
      .http()
      .post('/orders')
      .set(f.auth(member.token))
      .set(f.key())
      .send({
        fulfilmentMode: 'pickup',
        pickupSlotStart: g.slot,
        expectedTotalPaise: 20_000 * qty,
        groupOrderId: g.id,
      });
  }

  async function pay(member: U, orderId: string, total: number) {
    const start = await f
      .http()
      .post(`/orders/${orderId}/pay`)
      .set(f.auth(member.token))
      .set(f.key())
      .expect(201);
    await f.pay({ providerOrderId: start.body.providerOrderId, total, orderId });
    await f.settle();
  }

  /** Joins, orders and pays. */
  async function paidMember(g: Awaited<ReturnType<typeof group>>, qty = 1, u?: U) {
    const member = await join(g.token, u);
    const res = await order(g, member, qty);
    expect(res.status).toBe(201);
    await pay(member, res.body.id, 20_000 * qty);
    return { member, orderId: res.body.id as string };
  }

  async function close(id: string) {
    await prisma.groupOrder.update({
      where: { id },
      data: { closesAt: new Date(Date.now() - 1000) },
    });
    await groups.closeDue();
    await f.settle();
  }

  const statusOf = async (id: string) =>
    (await prisma.order.findUniqueOrThrow({ where: { id } })).status;

  async function refunded(orderId: string, amount: number) {
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId } });
    expect(razorpay.refunds.get(payment.providerPaymentId!)?.[0]).toMatchObject({ amount });
  }

  it('flag off: no group orders', async () => {
    await f.setFlag('group_orders', false);
    const u = await f.user();
    const res = await f.http().get('/group-orders/anything').set(f.auth(u.token)).expect(404);
    expect(res.body.error.code).toBe('feature_off');
  });

  it('each member pays alone; the maker sees nothing until the close, then one combined order', async () => {
    const g = await group();
    expect(g.view).toMatchObject({ status: 'open', members: 1 });
    expect(g.view.shareUrl).toContain(g.token);
    const a = await paidMember(g, 2, g.organiser);
    const b = await paidMember(g, 1);
    const late = await join(g.token);
    const unpaid = await order(g, late, 1);
    expect(unpaid.status).toBe(201);

    // Before the close: not in the maker's inbox, no "new order" notice.
    const before = await f
      .http()
      .get('/seller/orders?filter=new')
      .set(f.auth(g.m.token))
      .expect(200);
    expect(before.body.items.map((o: { id: string }) => o.id)).not.toContain(a.orderId);
    await f.http().get(`/seller/orders/${a.orderId}`).set(f.auth(g.m.token)).expect(404);
    await f.makerAct(g.m, a.orderId, 'accept').expect(404);
    await f.http().get(`/seller/group-orders/${g.id}`).set(f.auth(g.m.token)).expect(404);
    expect(
      await prisma.notification.count({
        where: { userId: g.m.userId, template: 'order_new_for_seller' },
      }),
    ).toBe(0);
    // The members see the group.
    const seen = await f.http().get(`/group-orders/${g.token}`).set(f.auth(late.token)).expect(200);
    expect(seen.body).toMatchObject({ status: 'open', members: 3, paidMembers: 2 });

    // The link's web preview names the maker, never who joined.
    const page = await f.http().get(`/together/${g.token}`).expect(200);
    expect(page.text).toContain('Office Pongal order');
    await f.http().get(`/together/${g.id}.AAAAAAAAAAAAAAAAAAAAAA`).expect(404);

    await close(g.id);
    // The unpaid member dropped out.
    expect(await statusOf(unpaid.body.id)).toBe('expired');
    const combined = await f
      .http()
      .get(`/seller/group-orders/${g.id}`)
      .set(f.auth(g.m.token))
      .expect(200);
    expect(combined.body).toMatchObject({
      status: 'closed',
      orders: 2,
      totalPaise: 60_000,
      items: [expect.objectContaining({ quantity: 3 })],
    });
    expect(combined.body.memberOrders.map((o: { id: string }) => o.id).sort()).toEqual(
      [a.orderId, b.orderId].sort(),
    );
    expect(
      await prisma.notification.count({
        where: { userId: g.m.userId, template: 'group_closed_for_seller' },
      }),
    ).toBe(1);
    await f.http().get(`/seller/orders/${a.orderId}`).set(f.auth(g.m.token)).expect(200);

    // The maker accepts the group at once; each member keeps their own handover code.
    await f
      .http()
      .post(`/seller/group-orders/${g.id}/accept`)
      .set(f.auth(g.m.token))
      .set(f.key())
      .expect(200);
    expect(await statusOf(a.orderId)).toBe('accepted');
    expect(await statusOf(b.orderId)).toBe('accepted');
    const code = (await f.http().get(`/orders/${b.orderId}`).set(f.auth(b.member.token))).body
      .pickupCode;
    expect(code).toMatch(/^\d{6}$/);
    for (const step of ['preparing', 'ready']) {
      await f
        .http()
        .post(`/seller/group-orders/${g.id}/${step}`)
        .set(f.auth(g.m.token))
        .set(f.key())
        .expect(200);
    }
    await f.makerAct(g.m, b.orderId, 'complete', { code }).expect(200);
    expect(await statusOf(b.orderId)).toBe('completed');
  });

  it('the maker rejects the group: every paid member is refunded in full', async () => {
    const g = await group();
    const a = await paidMember(g, 1, g.organiser);
    const b = await paidMember(g, 2);
    await close(g.id);
    await f
      .http()
      .post(`/seller/group-orders/${g.id}/reject`)
      .set(f.auth(g.m.token))
      .set(f.key())
      .send({ reason: 'cannot_make_in_time' })
      .expect(200);
    await f.settle();
    expect(await statusOf(a.orderId)).toBe('cancelled_by_seller');
    await refunded(a.orderId, 20_000);
    await refunded(b.orderId, 40_000);
  });

  it('a member may leave before the close (full refund), not after', async () => {
    const g = await group();
    await paidMember(g, 1, g.organiser);
    const leaver = await paidMember(g, 1);
    const stayer = await paidMember(g, 1);
    await f
      .http()
      .post(`/orders/${leaver.orderId}/cancel`)
      .set(f.auth(leaver.member.token))
      .set(f.key())
      .expect(200);
    await f.settle();
    await refunded(leaver.orderId, 20_000);
    // The maker never heard about any of it before the close.
    expect(await prisma.notification.count({ where: { userId: g.m.userId } })).toBe(0);
    // Nor can anyone chat about it yet.
    const chat = await f
      .http()
      .get(`/orders/${stayer.orderId}/messages`)
      .set(f.auth(stayer.member.token));
    expect(chat.status).toBe(404);
    await close(g.id);
    const res = await f
      .http()
      .post(`/orders/${stayer.orderId}/cancel`)
      .set(f.auth(stayer.member.token))
      .set(f.key());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('group_closed');
    const combined = await f
      .http()
      .get(`/seller/group-orders/${g.id}`)
      .set(f.auth(g.m.token))
      .expect(200);
    expect(combined.body.orders).toBe(2);
  });

  it('the organiser cancels before the close: all paid members refunded, group cancelled', async () => {
    const g = await group();
    const a = await paidMember(g, 1, g.organiser);
    const b = await paidMember(g, 1);
    const other = await join(g.token);
    await f
      .http()
      .post(`/group-orders/${g.token}/cancel`)
      .set(f.auth(other.token))
      .set(f.key())
      .expect(403);
    await f
      .http()
      .post(`/group-orders/${g.token}/cancel`)
      .set(f.auth(g.organiser.token))
      .set(f.key())
      .expect(200);
    await f.settle();
    expect(await statusOf(a.orderId)).toBe('cancelled_by_buyer');
    await refunded(a.orderId, 20_000);
    await refunded(b.orderId, 20_000);
    expect((await prisma.groupOrder.findUniqueOrThrow({ where: { id: g.id } })).status).toBe(
      'cancelled',
    );
    expect(
      await prisma.notification.count({
        where: { userId: b.member.userId, template: 'group_cancelled_for_member' },
      }),
    ).toBe(1);
  });

  it('a payment that lands after the close is refunded, never placed', async () => {
    const g = await group();
    await paidMember(g, 1, g.organiser);
    const slow = await join(g.token);
    const res = await order(g, slow, 1);
    const start = await f
      .http()
      .post(`/orders/${res.body.id}/pay`)
      .set(f.auth(slow.token))
      .set(f.key())
      .expect(201);
    await close(g.id);
    await f.pay({
      providerOrderId: start.body.providerOrderId,
      total: 20_000,
      orderId: res.body.id,
    });
    await f.settle();
    expect(await statusOf(res.body.id)).not.toBe('placed');
    await refunded(res.body.id, 20_000);
  });

  it('no payment can start once the close time has passed, even before the close job runs', async () => {
    const g = await group();
    const late = await join(g.token);
    const res = await order(g, late, 1);
    expect(res.status).toBe(201);
    await prisma.groupOrder.update({
      where: { id: g.id },
      data: { closesAt: new Date(Date.now() - 1000) },
    });
    const start = await f
      .http()
      .post(`/orders/${res.body.id}/pay`)
      .set(f.auth(late.token))
      .set(f.key());
    expect(start.status).toBe(409);
    expect(start.body.error.code).toBe('group_closed');
  });

  it('checkout rules: members only, the group slot, pickup, the group maker, before the close', async () => {
    const g = await group();
    const stranger = await f.user();
    const notMember = await order(g, stranger, 1);
    expect(notMember.status).toBe(403);
    expect(notMember.body.error.code).toBe('not_group_member');

    const member = await join(g.token);
    await f
      .http()
      .put(`/cart/items/${g.variantId}`)
      .set(f.auth(member.token))
      .send({ quantity: 1 })
      .expect(200);
    const bag = await f.http().get('/cart').set(f.auth(member.token)).expect(200);
    const otherSlot = bag.body.pickupSlots.find((s: { start: string }) => s.start !== g.slot);
    const wrongSlot = await f.http().post('/orders').set(f.auth(member.token)).set(f.key()).send({
      fulfilmentMode: 'pickup',
      pickupSlotStart: otherSlot.start,
      expectedTotalPaise: 20_000,
      groupOrderId: g.id,
    });
    expect(wrongSlot.status).toBe(409);
    expect(wrongSlot.body.error.code).toBe('pickup_slot_unavailable');

    // Another maker's bag can't join this group.
    const other = await f.shop();
    const p2 = await f.product(other, 10_000n);
    await f
      .http()
      .put(`/cart/items/${p2.variants[0]!.id}`)
      .set(f.auth(member.token))
      .send({ quantity: 1, replaceCart: true })
      .expect(200);
    const wrongMaker = await f.http().post('/orders').set(f.auth(member.token)).set(f.key()).send({
      fulfilmentMode: 'pickup',
      pickupSlotStart: g.slot,
      expectedTotalPaise: 10_000,
      groupOrderId: g.id,
    });
    expect(wrongMaker.status).toBe(409);
    expect(wrongMaker.body.error.code).toBe('group_other_maker');

    // One order per member at a time.
    const first = await order(g, member, 1);
    expect(first.status).toBe(201);
    const second = await order(g, member, 1);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('group_already_ordered');

    await close(g.id);
    const late = await join(g.token).catch(() => null);
    expect(late).toBeNull();
  });
});
