import { homePageHtml } from '../src/modules/privacy/site-page.js';
import type { INestApplication } from '@nestjs/common';
import { DELETION_COOLING_OFF_DAYS, LEGAL_VERSIONS } from '@xatu/shared';
import { PrivacyService } from '../src/modules/privacy/privacy.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  ageOtp,
  clearRateLimits,
  createTestApp,
  FakeFirebaseVerifier,
  phoneProofFor,
} from './support/app.js';
import { flows } from './support/flows.js';
import { approvedKyc } from './support/kyc.js';
import { withSlot } from './support/orders.js';
import type { FakeRazorpay } from './support/razorpay.js';

// Prompt 21: consent records, data export and account deletion (30-day cooling-off, blocked
// while anything is open, order and tax records moved to the retention store, every token
// revoked, the same phone can sign up again as a new person).
describe('Privacy: consent, export, account deletion (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let razorpay: FakeRazorpay;
  let f: ReturnType<typeof flows>;
  let privacy: PrivacyService;
  let n = 0;

  beforeAll(async () => {
    ({ app, razorpay } = await createTestApp());
    prisma = app.get(PrismaService);
    privacy = app.get(PrivacyService);
    const c = await prisma.category.upsert({
      where: { slug: 'terracotta' },
      update: {},
      create: { slug: 'terracotta', nameEn: 'Terracotta', nameTa: 'சுடுமண்' },
    });
    f = flows(app, razorpay, c.id);
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => {
    await prisma.featureFlag.deleteMany({ where: { key: 'whatsapp_otp' } });
    await app.close();
  });

  /** A brand-new phone signed in without accepting anything. */
  async function bareUser() {
    n += 1;
    const id = `${Date.now() % 1_000_000}`.padStart(6, '0') + String(n).padStart(3, '0');
    const idToken = `ok|priv-${id}|+918${id}`;
    const res = await f.http().post('/auth/session').send({ firebaseIdToken: idToken }).expect(200);
    return {
      token: res.body.accessToken as string,
      refreshToken: res.body.refreshToken as string,
      userId: res.body.user.id as string,
      idToken,
      phone: `+918${id}`,
    };
  }
  const accept = (token: string, decisions: object[]) =>
    f.http().post('/me/consents').set(f.auth(token)).send({ decisions });
  const required = [
    { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
    { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
  ];

  // ───────────────────────────── Consent ─────────────────────────────

  it('consent: required before checkout, optional ones off by default, version-checked', async () => {
    const u = await bareUser();
    const me = await f.http().get('/me').set(f.auth(u.token)).expect(200);
    expect(me.body.consentRequired).toBe(true);

    const list = await f.http().get('/me/consents').set(f.auth(u.token)).expect(200);
    expect(list.body.map((c: { purpose: string }) => c.purpose)).toEqual([
      'terms',
      'privacy',
      'marketing_push',
      'whatsapp',
      'location',
    ]);
    expect(list.body.every((c: { granted: boolean }) => !c.granted)).toBe(true);
    expect(list.body.filter((c: { needsAction: boolean }) => c.needsAction)).toHaveLength(2);

    // Checkout is refused until the terms and privacy policy are accepted.
    const seller = await f.shop();
    const p = await f.product(seller);
    await f
      .http()
      .put(`/cart/items/${p.variants[0]!.id}`)
      .set(f.auth(u.token))
      .send({ quantity: 1 })
      .expect(200);
    const blocked = await f
      .http()
      .post('/orders')
      .set(f.auth(u.token))
      .set(f.key())
      .send(withSlot({ fulfilmentMode: 'pickup', expectedTotalPaise: 45_000 }));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('consent_required');

    // A decision against an old version is refused, so nobody agrees to text they never saw.
    const stale = await accept(u.token, [
      { purpose: 'terms', granted: true, version: '2020-01-01' },
    ]);
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('consent_version_outdated');

    await accept(u.token, [
      ...required,
      { purpose: 'marketing_push', granted: true, version: LEGAL_VERSIONS.privacy },
    ]).expect(200);
    expect((await f.http().get('/me').set(f.auth(u.token))).body.consentRequired).toBe(false);

    // Withdrawing is as easy as granting, and the history is kept.
    await accept(u.token, [
      { purpose: 'marketing_push', granted: false, version: LEGAL_VERSIONS.privacy },
    ]).expect(200);
    const after = await f.http().get('/me/consents').set(f.auth(u.token)).expect(200);
    expect(
      after.body.find((c: { purpose: string }) => c.purpose === 'marketing_push'),
    ).toMatchObject({
      granted: false,
    });
    const rows = await prisma.consentRecord.findMany({
      where: { userId: u.userId, purpose: 'marketing_push' },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.withdrawnAt).not.toBeNull();

    // Required consents can't be withdrawn here: that is account deletion.
    await accept(u.token, [
      { purpose: 'terms', granted: false, version: LEGAL_VERSIONS.terms },
    ]).expect(400);
  });

  it('consent: can be given with the first sign-in, in the same step', async () => {
    n += 1;
    const id = `${Date.now() % 1_000_000}`.padStart(6, '0') + String(n).padStart(3, '0');
    const res = await f
      .http()
      .post('/auth/session')
      .send({ firebaseIdToken: `ok|priv-${id}|+918${id}`, consents: required })
      .expect(200);
    expect(res.body.user.consentRequired).toBe(false);
    expect(await prisma.consentRecord.count({ where: { userId: res.body.user.id } })).toBe(2);
  });

  // ───────────────────────────── Legal pages ─────────────────────────────

  it('website: a front page and a support page, in Tamil and English, linking the legal pages', async () => {
    for (const [path, en, ta] of [
      ['/', 'Homemade and handmade, near you', 'உங்கள் அருகில்'],
      ['/support', 'Help and support', 'உதவி மற்றும் ஆதரவு'],
    ] as const) {
      const english = await f.http().get(`${path}?lang=en`).expect(200);
      expect(english.headers['content-type']).toContain('text/html');
      expect(english.text).toContain(en);
      expect(english.text).toContain('href="/privacy?lang=en"');
      expect(english.text).toContain('href="/account-deletion?lang=en"');
      expect((await f.http().get(path).expect(200)).text).toContain(ta);
    }
    // Not in the stores yet: no download button that leads nowhere.
    const home = await f.http().get('/?lang=en').expect(200);
    expect(home.text).toContain('coming to Google Play');
    expect(home.text).not.toContain('play.google.com');
    expect(home.headers['content-security-policy']).toContain("font-src 'self'");
    for (const src of ['/site/stork.webp', '/site/figtree.woff2']) {
      expect(home.text).toContain(src);
      await f.http().get(src).expect(200);
    }
    await f.http().get('/site/..%2F..%2F..%2Fpackage.json').expect(404);
    await f.http().get('/site/none.webp').expect(404);
  });

  it('website: download buttons once the store addresses are set', () => {
    const html = homePageHtml('en', { play: 'https://play.google.com/x', apple: '' });
    expect(html).toContain('href="https://play.google.com/x"');
    expect(html).not.toContain('coming to Google Play');
    expect(html).not.toContain('>App Store</a>');
  });

  it('legal: privacy, terms and account deletion as web pages in Tamil and English', async () => {
    const info = await f.http().get('/legal/info').expect(200);
    expect(info.body.retentionYears).toBe(8);
    for (const [path, en] of [
      ['/privacy', 'Privacy policy'],
      ['/terms', 'Terms of use'],
      ['/account-deletion', 'account'],
    ] as const) {
      const ta = await f.http().get(path).expect(200);
      expect(ta.headers['content-type']).toMatch(/text\/html/);
      expect(ta.headers['content-security-policy']).toContain("default-src 'none'");
      expect(ta.text).toContain('<html lang="ta">');
      expect(ta.text).toContain('வரைவு'); // draft notice until the lawyer signs off
      const english = await f.http().get(`${path}?lang=en`).expect(200);
      expect(english.text).toContain(en);
      expect(english.text).toContain('Grievance officer');
      // Every placeholder is filled.
      expect(english.text + ta.text).not.toMatch(/\{(app|entity|address|years|days|version)\}/);
    }
  });

  // ───────────────────────────── Export ─────────────────────────────

  it('export: my own data as JSON, limited per day', async () => {
    const o = await f.completedOrder(2);
    const res = await f.http().get('/me/export').set(f.auth(o.buyer.token)).expect(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="my-data-/);
    expect(res.body.profile.id).toBe(o.buyer.userId);
    expect(res.body.orders.map((x: { id: string }) => x.id)).toContain(o.orderId);
    expect(res.body.consents.length).toBeGreaterThan(0);
    expect(res.body.shop).toBeNull();
    // No other person's phone number or the maker's pickup point.
    expect(JSON.stringify(res.body)).not.toMatch(/pickupAddressLine|bankToken/);

    const shop = await f.http().get('/me/export').set(f.auth(o.seller.token)).expect(200);
    expect(shop.body.shop.handle).toBe(o.seller.handle);

    for (let i = 0; i < 2; i++)
      await f.http().get('/me/export').set(f.auth(o.buyer.token)).expect(200);
    await f.http().get('/me/export').set(f.auth(o.buyer.token)).expect(429);
  });

  // ───────────────────────────── Deletion ─────────────────────────────

  it('deletion: blocked while an order, a payout or staff access is still open', async () => {
    const seller = await f.shop();
    const o = await f.paidOrder(seller);
    const buyerStatus = await f.http().get('/me/deletion').set(f.auth(o.buyer.token)).expect(200);
    expect(buyerStatus.body.blockers).toEqual([{ kind: 'open_orders', count: 1 }]);
    const sellerStatus = await f.http().get('/me/deletion').set(f.auth(seller.token)).expect(200);
    expect(sellerStatus.body.blockers).toContainEqual({ kind: 'open_shop_orders', count: 1 });

    const res = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(o.buyer.token))
      .send({ firebaseIdToken: o.buyer.idToken })
      .expect(409);
    expect(res.body.error.code).toBe('deletion_blocked');
    expect(res.body.error.details.blockers).toEqual([{ kind: 'open_orders', count: 1 }]);

    // A maker with money still to be paid out.
    const done = await f.completedOrder(2);
    const payout = await f.http().get('/me/deletion').set(f.auth(done.seller.token)).expect(200);
    expect(payout.body.blockers).toEqual([
      { kind: 'payout_pending', count: 1, amountPaise: expect.stringMatching(/^\d+$/) },
    ]);

    // Staff must be removed by a super admin first.
    const staff = await f.staff('support');
    const s = await f.http().get('/me/deletion').set(f.auth(staff.appToken)).expect(200);
    expect(s.body.blockers).toEqual([{ kind: 'staff_access', count: 1 }]);
  });

  it('deletion: needs a fresh phone sign-in of the same number', async () => {
    const u = await bareUser();
    const other = await bareUser();
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ firebaseIdToken: other.idToken })
      .expect(403);
    const stale = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ firebaseIdToken: `${u.idToken}|stale` })
      .expect(401);
    expect(stale.body.error.code).toBe('reauth_required');
  });

  /** A fresh phone that has never signed in (+916…). */
  function newPhone(): string {
    n += 1;
    return `+916${`${Date.now() % 1_000_000}`.padStart(6, '0')}${String(n).padStart(3, '0')}`;
  }

  /** A brand-new user who signed up with a WhatsApp code (no Firebase id). */
  async function whatsAppUser() {
    const phone = newPhone();
    const res = await f
      .http()
      .post('/auth/session')
      .send({ phoneProof: await phoneProofFor(app, phone) })
      .expect(200);
    // A new code for the same phone needs the 30 s gap: move the first one back in time.
    await ageOtp(app, phone, 31);
    return {
      token: res.body.accessToken as string,
      userId: res.body.user.id as string,
      phone,
    };
  }

  it('deletion: can be confirmed with a WhatsApp code for the same number', async () => {
    const u = await bareUser();
    const wrong = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ phoneProof: await phoneProofFor(app, newPhone()) })
      .expect(403);
    expect(wrong.body.error.code).toBe('reauth_wrong_number');

    const proof = await phoneProofFor(app, u.phone);
    // Both kinds at once is refused.
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ phoneProof: proof, firebaseIdToken: u.idToken })
      .expect(400);
    const res = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ phoneProof: proof })
      .expect(201);
    const due = new Date(res.body.dueAt).getTime() - Date.now();
    expect(Math.round(due / 86_400_000)).toBe(DELETION_COOLING_OFF_DAYS);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: u.userId } })).deletionRequestedAt,
    ).not.toBeNull();
    // The proof was spent.
    await f.http().post('/auth/session').send({ phoneProof: proof }).expect(401);
  });

  it('deletion: a WhatsApp code older than 10 minutes is refused', async () => {
    const u = await whatsAppUser();
    const proof = await phoneProofFor(app, u.phone);
    await ageOtp(app, u.phone, 601);
    const res = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ phoneProof: proof })
      .expect(401);
    expect(res.body.error.code).toBe('invalid_phone_proof');
  });

  it('deletion: a WhatsApp-only account can confirm by Firebase SMS with its number', async () => {
    const u = await whatsAppUser();
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ firebaseIdToken: `ok|priv-other-${u.userId}|${newPhone()}` })
      .expect(403);
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ firebaseIdToken: `ok|priv-sms-${u.userId}|${u.phone}` })
      .expect(201);
    // That SMS sign-in made a Firebase user: it is linked now, so the wipe deletes it.
    const linked = await prisma.user.findUniqueOrThrow({ where: { id: u.userId } });
    expect(linked.firebaseUid).toBe(`priv-sms-${u.userId}`);
    await privacy.runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    await f.settle();
    expect(FakeFirebaseVerifier.deleted).toContain(`priv-sms-${u.userId}`);
  });

  it('deletion: a WhatsApp-only account is wiped without any Firebase delete', async () => {
    const u = await whatsAppUser();
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(u.token))
      .send({ phoneProof: await phoneProofFor(app, u.phone) })
      .expect(201);
    await privacy.runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    await f.settle();

    const gone = await prisma.user.findUniqueOrThrow({ where: { id: u.userId } });
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.phone).not.toBe(u.phone);
    expect(await prisma.otpChallenge.count({ where: { phone: u.phone } })).toBe(0);
    const event = await prisma.outboxEvent.findFirstOrThrow({
      where: { topic: 'identity.user_deleted', aggregateId: u.userId },
    });
    expect(event.payload).toMatchObject({ firebaseUid: null });
    expect(event).toMatchObject({ publishedAt: expect.any(Date), deadAt: null, lastError: null });
    expect(FakeFirebaseVerifier.deleted).not.toContain(null);
    expect(FakeFirebaseVerifier.deleted).not.toContain(undefined);
    expect(FakeFirebaseVerifier.deleted).not.toContain(`deleted:${u.userId}`);
  });

  it('deletion: signs out everywhere and hides the shop at once; signing in again cancels', async () => {
    const seller = await f.shop();
    const sessions = await prisma.session.count({
      where: { userId: seller.userId, revokedAt: null },
    });
    expect(sessions).toBeGreaterThan(0);
    await f.http().get(`/shops/${seller.handle}`).expect(200);

    const res = await f
      .http()
      .post('/me/deletion')
      .set(f.auth(seller.token))
      .send({ firebaseIdToken: seller.idToken })
      .expect(201);
    const due = new Date(res.body.dueAt).getTime() - Date.now();
    expect(Math.round(due / 86_400_000)).toBe(DELETION_COOLING_OFF_DAYS);

    // Every token is dead at once: access token, refresh token, push tokens.
    await f.http().get('/me').set(f.auth(seller.token)).expect(401);
    await f.http().post('/auth/refresh').send({ refreshToken: seller.refreshToken }).expect(401);
    expect(await prisma.session.count({ where: { userId: seller.userId, revokedAt: null } })).toBe(
      0,
    );
    await f.http().get(`/shops/${seller.handle}`).expect(404);
    await f.http().get(`/s/${seller.handle}`).expect(404);
    expect(
      (await prisma.sellerProfile.findUniqueOrThrow({ where: { id: seller.id } })).status,
    ).toBe('closed');

    // Signing in again within the cooling-off period cancels it; the shop comes back paused.
    const back = await f
      .http()
      .post('/auth/session')
      .send({ firebaseIdToken: seller.idToken })
      .expect(200);
    expect(back.body).toMatchObject({ isNewUser: false, deletionCancelled: true });
    expect(back.body.user.id).toBe(seller.userId);
    const shop = await prisma.sellerProfile.findUniqueOrThrow({ where: { id: seller.id } });
    expect(shop.status).toBe('paused');
    const row = await prisma.accountDeletion.findFirstOrThrow({ where: { userId: seller.userId } });
    expect(row.cancelledAt).not.toBeNull();
    await f.http().get('/me').set(f.auth(back.body.accessToken)).expect(200);
  });

  it('deletion: after 30 days personal data is gone everywhere except the retention store', async () => {
    // A buyer with a finished delivery order, an address, a review, a chat message, a report
    // and a grievance; a maker with a shop and KYC and nothing left to pay out.
    const o = await f.completedOrder(2);
    const buyer = o.buyer;
    const name = `Zyxbuyer${Date.now().toString(36)}`;
    await prisma.user.update({ where: { id: buyer.userId }, data: { name } });
    await f
      .http()
      .post('/me/addresses')
      .set(f.auth(buyer.token))
      .send({
        name,
        phone: '9876501234',
        line1: '7, Zyx Street',
        city: 'Trichy',
        pincode: '620003',
      })
      .expect(201);
    await prisma.order.update({
      where: { id: o.orderId },
      data: { addressSnapshot: { name, phone: buyer.phone, line1: '7, Zyx Street' } },
    });
    await f
      .http()
      .post('/reviews')
      .set(f.auth(buyer.token))
      .set(f.key())
      .send({ orderItemId: o.orderItemId, rating: 5, body: 'Lovely pot, good glaze.' })
      .expect(201);
    await f
      .http()
      .post('/grievances')
      .set(f.auth(buyer.token))
      .set(f.key())
      .send({ category: 'other', description: `Please call ${name} about my order.` })
      .expect(201);
    await prisma.orderMessage.create({
      data: {
        orderId: o.orderId,
        senderId: buyer.userId,
        senderRole: 'buyer',
        body: `Hi, ${name}`,
      },
    });

    const maker = await f.shop();
    await approvedKyc(prisma, maker.id);
    const businessName = `Zyxshop${Date.now().toString(36)}`;
    await prisma.sellerProfile.update({ where: { id: maker.id }, data: { businessName } });

    for (const u of [buyer, maker]) {
      await f
        .http()
        .post('/me/deletion')
        .set(f.auth(u.token))
        .send({ firebaseIdToken: u.idToken })
        .expect(201);
    }

    // Not wiped before the due time.
    await privacy.runDue(new Date());
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: buyer.userId } })).deletedAt,
    ).toBeNull();

    const later = new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000);
    const done = await privacy.runDue(later);
    expect(done).toBeGreaterThanOrEqual(2);
    await f.settle();

    const gone = await prisma.user.findUniqueOrThrow({ where: { id: buyer.userId } });
    expect(gone.deletedAt).not.toBeNull();
    expect(gone.phone).not.toBe(buyer.phone);
    expect(gone.name).toBeNull();

    // The Firebase account is deleted too (through the outbox).
    expect(FakeFirebaseVerifier.deleted).toEqual(
      expect.arrayContaining([buyer.idToken.split('|')[1], maker.idToken.split('|')[1]]),
    );

    // The order record is kept for the legal period, apart from live data.
    const kept = await prisma.retainedRecord.findMany({ where: { subjectId: buyer.userId } });
    expect(kept.map((r) => r.kind)).toEqual(expect.arrayContaining(['order', 'grievance']));
    const years = (kept[0]!.retainUntil.getTime() - Date.now()) / (365.25 * 86_400_000);
    expect(Math.round(years)).toBe(8);
    expect(
      (await prisma.retainedRecord.findMany({ where: { subjectId: maker.userId } })).map(
        (r) => r.kind,
      ),
    ).toEqual(expect.arrayContaining(['shop', 'kyc']));

    // The review stays with its text (owner decision), without a name; the order's live copy
    // has no address.
    const reviews = await f.http().get(`/products/${o.productId}/reviews`).expect(200);
    expect(reviews.body.items[0]).toMatchObject({
      rating: 5,
      body: 'Lovely pot, good glaze.',
      buyerName: null,
    });
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: o.orderId } })).addressSnapshot,
    ).toBeNull();

    // The strongest check: no text or JSON column outside the retention store and the audit
    // log still holds the phone number, the name or the shop name.
    const hits = await piiScan([buyer.phone, maker.phone, name, businessName]);
    expect(hits).toEqual([]);

    // The old refresh token is refused, and the same phone signs up as a new person.
    await f.http().post('/auth/refresh').send({ refreshToken: buyer.refreshToken }).expect(401);
    const again = await f
      .http()
      .post('/auth/session')
      .send({ firebaseIdToken: buyer.idToken.replace('|', '|new-') })
      .expect(200);
    expect(again.body.isNewUser).toBe(true);
    expect(again.body.user.id).not.toBe(buyer.userId);
    expect(again.body.user.phone).toBe(buyer.phone);

    // The deletion log says what was done, without personal data.
    const log = await prisma.accountDeletion.findFirstOrThrow({ where: { userId: buyer.userId } });
    expect(log.completedAt).not.toBeNull();
    expect(JSON.stringify(log.summary)).not.toContain(buyer.phone);
  });

  it("shop chat: a wiped buyer's messages are emptied and their blocks gone; the shop keeps the thread; export has their messages", async () => {
    await f.setFlag('shop_chat', true);
    const buyer = await bareUser();
    const other = await f.user();
    const maker = await f.shop();
    const conv = await prisma.shopConversation.create({
      data: { buyerId: buyer.userId, sellerId: maker.id, lastMessageAt: new Date() },
    });
    await prisma.shopMessage.createMany({
      data: [
        {
          conversationId: conv.id,
          senderId: buyer.userId,
          senderRole: 'buyer',
          body: 'Zyxbuyer words',
          photoIds: [crypto.randomUUID()],
        },
        {
          conversationId: conv.id,
          senderId: maker.userId,
          senderRole: 'seller',
          body: 'Shop reply stays',
        },
      ],
    });
    await prisma.chatBlock.createMany({
      data: [
        { sellerId: maker.id, userId: buyer.userId, blockedBySeller: true },
        { sellerId: maker.id, userId: other.userId, blockedBySeller: true },
      ],
    });

    const exp = await f.http().get('/me/export').set(f.auth(buyer.token)).expect(200);
    expect(exp.body.shopMessages.map((m: { body: string }) => m.body)).toEqual(['Zyxbuyer words']);

    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(buyer.token))
      .send({ firebaseIdToken: buyer.idToken })
      .expect(201);
    await privacy.runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    await f.settle();

    const mine = await prisma.shopMessage.findFirstOrThrow({
      where: { conversationId: conv.id, senderId: buyer.userId },
    });
    expect(mine).toMatchObject({ body: '', photoIds: [] });
    expect(mine.redactedAt).not.toBeNull();
    const theirs = await prisma.shopMessage.findFirstOrThrow({
      where: { conversationId: conv.id, senderId: maker.userId },
    });
    expect(theirs.body).toBe('Shop reply stays');
    expect(await prisma.chatBlock.count({ where: { userId: buyer.userId } })).toBe(0);
    expect(await prisma.chatBlock.count({ where: { userId: other.userId } })).toBe(1);
    const inbox = await f
      .http()
      .get('/conversations?role=seller')
      .set(f.auth(maker.token))
      .expect(200);
    expect(inbox.body.items.map((c: { id: string }) => c.id)).toContain(conv.id);
    expect(await piiScan(['Zyxbuyer'])).toEqual([]);
  });

  it('shop chat: deleting a shop owner removes the blocks their shop set', async () => {
    const buyer = await f.user();
    const maker = await f.shop();
    await approvedKyc(prisma, maker.id);
    await prisma.chatBlock.create({
      data: { sellerId: maker.id, userId: buyer.userId, blockedBySeller: true },
    });
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(maker.token))
      .send({ firebaseIdToken: maker.idToken })
      .expect(201);
    await privacy.runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    await f.settle();
    expect(await prisma.chatBlock.count({ where: { sellerId: maker.id } })).toBe(0);
  });

  it("reels: a wiped seller's reels end deleted with empty captions, links and edit history gone", async () => {
    const maker = await f.shop();
    await approvedKyc(prisma, maker.id);
    const p = await f.product(maker);
    const media = (purpose: 'reel_video' | 'reel_cover') =>
      prisma.mediaAsset.create({
        data: {
          ownerId: maker.userId,
          purpose,
          status: 'ready',
          uploadKey: `up-${crypto.randomUUID()}`,
          declaredType: purpose === 'reel_video' ? 'video/mp4' : 'image/jpeg',
          declaredBytes: 1000,
        },
      });
    const reel = await prisma.reel.create({
      data: {
        sellerId: maker.id,
        videoMediaId: (await media('reel_video')).id,
        coverMediaId: (await media('reel_cover')).id,
        caption: 'Fresh pots today',
        durationMs: 10000,
        products: { create: { productId: p.id, position: 0 } },
        edits: {
          create: { before: { caption: 'old pots' }, after: { caption: 'Fresh pots today' } },
        },
      },
    });
    const earlier = await prisma.reel.create({
      data: {
        sellerId: maker.id,
        videoMediaId: (await media('reel_video')).id,
        coverMediaId: (await media('reel_cover')).id,
        caption: 'Old caption',
        heldReason: 'reported',
        durationMs: 8000,
        deletedAt: new Date(Date.now() - 86_400_000),
      },
    });
    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(maker.token))
      .send({ firebaseIdToken: maker.idToken })
      .expect(201);
    await privacy.runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    await f.settle();
    const after = await prisma.reel.findUniqueOrThrow({ where: { id: reel.id } });
    const old = await prisma.reel.findUniqueOrThrow({ where: { id: earlier.id } });
    expect(old.caption).toBe('');
    expect(old.heldReason).toBeNull();
    expect(old.deletedAt!.getTime()).toBe(earlier.deletedAt!.getTime());
    expect(after.deletedAt).not.toBeNull();
    expect(after.caption).toBe('');
    expect(await prisma.reelProduct.count({ where: { reelId: reel.id } })).toBe(0);
    expect(await prisma.reelEdit.count({ where: { reelId: reel.id } })).toBe(0);
    const files = await prisma.mediaAsset.findMany({
      where: { id: { in: [reel.videoMediaId, reel.coverMediaId] } },
    });
    expect(files.every((m) => m.status === 'rejected')).toBe(true);
  });

  async function bareReel(
    maker: { id: string; userId: string },
    data: { caption?: string; likeCount?: number } = {},
  ) {
    const media = (purpose: 'reel_video' | 'reel_cover') =>
      prisma.mediaAsset.create({
        data: {
          ownerId: maker.userId,
          purpose,
          status: 'ready',
          uploadKey: `up-${crypto.randomUUID()}`,
          declaredType: purpose === 'reel_video' ? 'video/mp4' : 'image/jpeg',
          declaredBytes: 1000,
        },
      });
    return prisma.reel.create({
      data: {
        sellerId: maker.id,
        videoMediaId: (await media('reel_video')).id,
        coverMediaId: (await media('reel_cover')).id,
        caption: data.caption ?? '',
        likeCount: data.likeCount ?? 0,
        durationMs: 10000,
      },
    });
  }

  it("reels: a wiped buyer's likes and views go and each reel's like count drops by one (never below 0)", async () => {
    const buyer = await bareUser();
    const keep = await bareUser();
    const maker = await f.shop();
    const a = await bareReel(maker, { likeCount: 5 });
    const b = await bareReel(maker, { likeCount: 1 });
    // A count that was already out of step: the wipe must not push it below 0.
    const c = await bareReel(maker, { likeCount: 0 });
    const untouched = await bareReel(maker, { likeCount: 7 });
    await prisma.reelLike.createMany({
      data: [a, b, c].map((r) => ({ userId: buyer.userId, reelId: r.id })),
    });
    await prisma.reelLike.create({ data: { userId: keep.userId, reelId: a.id } });
    // Comments: two of theirs that are shown, one staff hid (already off the count), one of another's.
    await prisma.reelComment.createMany({
      data: [
        { reelId: a.id, userId: buyer.userId, body: 'Zyxcomment one' },
        { reelId: a.id, userId: buyer.userId, body: 'Zyxcomment two' },
        { reelId: a.id, userId: buyer.userId, body: 'Zyxheld', moderationStatus: 'held' },
        { reelId: a.id, userId: keep.userId, body: 'Someone else' },
      ],
    });
    await prisma.reel.update({ where: { id: a.id }, data: { commentCount: 3 } });
    await prisma.reelWatch.createMany({
      data: [
        {
          reelId: a.id,
          viewerKey: `u:${buyer.userId}`,
          day: new Date('2026-01-02'),
          lastSeenAt: new Date(),
        },
        {
          reelId: a.id,
          viewerKey: `u:${keep.userId}`,
          day: new Date('2026-01-02'),
          lastSeenAt: new Date(),
        },
      ],
    });
    const exp = await f.http().get('/me/export').set(f.auth(buyer.token)).expect(200);
    expect(exp.body.reelLikes.map((l: { reelId: string }) => l.reelId).sort()).toEqual(
      [a.id, b.id, c.id].sort(),
    );
    expect(exp.body.reels).toEqual([]);
    expect(exp.body.reelComments.map((c: { body: string }) => c.body).sort()).toEqual([
      'Zyxcomment one',
      'Zyxcomment two',
      'Zyxheld',
    ]);
    // Their own watch history (never another person's) and the reel a follow came from.
    expect(exp.body.reelWatches).toEqual([
      { reelId: a.id, day: '2026-01-02', completed: false, lastSeenAt: expect.any(String) },
    ]);
    await prisma.shopFollow.create({
      data: { userId: buyer.userId, sellerId: maker.id, sourceReelId: a.id },
    });
    const withFollow = await f.http().get('/me/export').set(f.auth(buyer.token)).expect(200);
    expect(withFollow.body.following).toEqual([
      { shop: expect.any(String), since: expect.any(String), sourceReelId: a.id },
    ]);

    await f
      .http()
      .post('/me/deletion')
      .set(f.auth(buyer.token))
      .send({ firebaseIdToken: buyer.idToken })
      .expect(201);
    await privacy.runDue(new Date(Date.now() + (DELETION_COOLING_OFF_DAYS + 1) * 86_400_000));
    await f.settle();

    const counts = async () =>
      Object.fromEntries(
        (
          await prisma.reel.findMany({
            where: { id: { in: [a, b, c, untouched].map((r) => r.id) } },
          })
        ).map((r) => [r.id, r.likeCount]),
      );
    expect(await counts()).toEqual({ [a.id]: 4, [b.id]: 0, [c.id]: 0, [untouched.id]: 7 });
    expect(await prisma.reelLike.count({ where: { userId: buyer.userId } })).toBe(0);
    expect(await prisma.reelComment.count({ where: { userId: buyer.userId } })).toBe(0);
    expect(await prisma.reel.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({
      commentCount: 1,
    });
    expect(await prisma.reelLike.count({ where: { userId: keep.userId } })).toBe(1);
    expect(await prisma.reelWatch.count({ where: { viewerKey: `u:${buyer.userId}` } })).toBe(0);
    expect(await prisma.reelWatch.count({ where: { viewerKey: `u:${keep.userId}` } })).toBe(1);
  });

  it("reels: a seller's export lists their reels (with edits and tags) and nobody else's", async () => {
    const maker = await f.shop();
    const other = await f.shop();
    const p = await f.product(maker);
    const mine = await bareReel(maker, { caption: 'Zyxexport caption' });
    await prisma.reelProduct.create({ data: { reelId: mine.id, productId: p.id, position: 0 } });
    await prisma.reelEdit.create({
      data: {
        reelId: mine.id,
        before: { caption: 'old' },
        after: { caption: 'Zyxexport caption' },
      },
    });
    await bareReel(other, { caption: 'Zyxsomeone else' });
    const exp = await f.http().get('/me/export').set(f.auth(maker.token)).expect(200);
    expect(exp.body.reels).toHaveLength(1);
    expect(exp.body.reels[0]).toMatchObject({
      id: mine.id,
      caption: 'Zyxexport caption',
      status: 'live',
      productIds: [p.id],
      edits: [{ before: { caption: 'old' }, after: { caption: 'Zyxexport caption' } }],
    });
    expect(JSON.stringify(exp.body)).not.toContain('Zyxsomeone');
    expect(exp.body.reelLikes).toEqual([]);
  });

  /** Every text, varchar, citext and JSON column holding any of `needles`, as "table.column". */
  async function piiScan(needles: string[]): Promise<string[]> {
    const cols = await prisma.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND data_type IN ('text', 'character varying', 'jsonb', 'json', 'USER-DEFINED', 'ARRAY')
        AND (udt_name IN ('text', 'varchar', 'jsonb', 'json', 'citext', '_text'))
        AND table_name NOT IN ('retained_records', 'admin_audit_logs', '_prisma_migrations')`;
    const hits: string[] = [];
    for (const c of cols) {
      for (const needle of needles) {
        const rows = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
          `SELECT count(*) AS n FROM "${c.table_name}" WHERE "${c.column_name}"::text LIKE $1`,
          `%${needle}%`,
        );
        if (Number(rows[0]!.n) > 0) hits.push(`${c.table_name}.${c.column_name}`);
      }
    }
    return hits;
  }
});
