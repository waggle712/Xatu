// Builders for the pre-launch scenarios. Everything a buyer, maker or staff member does goes
// through the API over HTTP, exactly as the app and the staff console do it. The database is
// only read, to check what the API can't show (the ledger, stored webhooks).
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import sharp from 'sharp';
import { inject } from 'vitest';
import { API_URL, FAKES_URL } from './config.ts';
import { clearRateLimits } from './docker.ts';
import { call, expectStatus, type Json, waitFor } from './http.ts';
import { signIn, type SignedIn } from './people.ts';

export const envFile = () => inject('envFile');
export const staff = () => inject('staff');

/** Clears the per-IP rate limits (every request in a test run comes from one address). */
export const freshLimits = () => clearRateLimits(envFile());

export async function person(): Promise<SignedIn> {
  freshLimits();
  return signIn();
}

// ───────────────────────────── Database (read-only checks) ─────────────────────────────

export async function sql<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = new pg.Client({ connectionString: inject('ownerDbUrl') });
  await client.connect();
  try {
    return (await client.query(text, params)).rows as T[];
  } finally {
    await client.end();
  }
}

/** Every ledger transaction is balanced: debits equal credits. Returns the unbalanced ids. */
export async function unbalancedLedgerTransactions(): Promise<string[]> {
  const rows = await sql<{ id: string }>(`
    SELECT transaction_id AS id
      FROM ledger_entries
     GROUP BY transaction_id
    HAVING SUM(CASE WHEN direction = 'debit' THEN amount_paise ELSE 0 END)
        <> SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE 0 END)`);
  return rows.map((r) => r.id);
}

// ───────────────────────────── Fakes (Razorpay, Expo push) ─────────────────────────────

export async function fake<T = Json>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${FAKES_URL}${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`fake ${method} ${path} → ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

export interface FakeState {
  refunds: Record<string, { id: string; amount: number; status: string; receipt: string }[]>;
  pushes: { to: string; title?: string; body?: string; data?: Record<string, unknown> }[];
  deliveries: { event: string; eventId: string; status: number }[];
}
export const fakeState = (pushTo?: string) =>
  fake<FakeState>('GET', `/_fake/state${pushTo ? `?pushTo=${encodeURIComponent(pushTo)}` : ''}`);

// ───────────────────────────── Shops and products ─────────────────────────────

export interface Shop extends SignedIn {
  shopId: string;
  handle: string;
}

let shopCount = 0;
const EVERY_DAY = Object.fromEntries(
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [
    d,
    [{ open: '06:00', close: '22:00' }],
  ]),
);

/**
 * A maker's shop, live: details filled in, submitted, KYC sent, and ops approving the KYC
 * (which opens a waiting shop).
 */
export async function openShop(): Promise<Shop> {
  const owner = await person();
  shopCount += 1;
  const handle = `pre_${Date.now().toString(36)}${shopCount}`;
  const created = await expectStatus<{ id: string }>(201, 'POST', '/sellers', {
    token: owner.token,
    body: {
      businessName: `Prelaunch Maker ${shopCount}`,
      handle,
      categoryId: inject('categoryId'),
    },
  });
  await expectStatus(200, 'PATCH', `/sellers/${created.id}`, {
    token: owner.token,
    body: {
      storyEn: 'Potter making diyas in Woraiyur.',
      storyTa: 'வொரையூரில் குயவர்.',
      areaName: 'Woraiyur',
      city: 'Trichy',
      pincode: '620003',
      location: { lat: 10.828512, lng: 78.679534 },
      pickupAddressLine: '12, Kumaran Street, Woraiyur',
      pickupLandmark: 'Near the temple tank',
      openingHours: EVERY_DAY,
      pickupAvailable: true,
    },
  });
  await expectStatus(200, 'POST', `/sellers/${created.id}/submit`, { token: owner.token });
  await expectStatus(200, 'PUT', '/seller/kyc', {
    token: owner.token,
    body: {
      legalName: 'Lakshmi Narayanan',
      pan: 'ABCDE1234F',
      bankAccountNumber: '123456789012',
      ifsc: 'SBIN0001234',
    },
  });
  await expectStatus(200, 'POST', `/admin/kyc/${created.id}/decide`, {
    token: staff().ops.console,
    idem: true,
    body: { decision: 'approve', note: 'PAN and bank match' },
  });
  return { ...owner, shopId: created.id, handle };
}

/** Uploads a photo the way the phone does and waits for the worker to mark it ready. */
export async function readyPhoto(token: string, timeoutMs = 60_000): Promise<string> {
  const mediaId = await uploadPhoto(token);
  await waitFor(
    'the photo to be processed',
    async () => {
      const m = await expectStatus<{ status: string; rejectReason?: string }>(
        200,
        'GET',
        `/media/${mediaId}`,
        { token },
      );
      if (m.status === 'rejected') throw new Error(`Photo rejected: ${m.rejectReason}`);
      return m.status === 'ready';
    },
    timeoutMs,
  );
  return mediaId;
}

/**
 * Uploads a photo and marks the upload complete; processing is then up to the worker. `noisy`
 * makes a large, hard-to-compress photo that keeps the worker busy for a while.
 */
export async function uploadPhoto(token: string, size = 1200, noisy = false): Promise<string> {
  const body = await sharp({
    create: {
      width: size,
      height: size,
      channels: 3,
      background: '#e3a62f',
      ...(noisy ? { noise: { type: 'gaussian' as const, mean: 128, sigma: 40 } } : {}),
    },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
  const ticket = await expectStatus<{ mediaId: string; uploadUrl: string }>(
    201,
    'POST',
    '/media/uploads',
    { token, body: { purpose: 'product_photo', contentType: 'image/jpeg', byteSize: body.length } },
  );
  await expectStatus(200, 'PUT', new URL(ticket.uploadUrl).pathname, {
    body,
    headers: { 'content-type': 'image/jpeg' },
  });
  await expectStatus(200, 'POST', `/media/${ticket.mediaId}/complete`, { token });
  return ticket.mediaId;
}

export interface Product {
  id: string;
  variantId: string;
  pricePaise: number;
}

/** A published product with `stock` units at `pricePaise`. */
export async function liveProduct(
  shop: Shop,
  opts: { stock?: number; pricePaise?: number } = {},
): Promise<Product> {
  const pricePaise = opts.pricePaise ?? 45_000;
  const draft = await expectStatus<{ id: string }>(201, 'POST', '/seller/products', {
    token: shop.token,
    body: {
      id: randomUUID(),
      title: 'Terracotta diya set, 6 pieces',
      titleTa: 'மண் அகல் விளக்கு, 6',
      categoryId: inject('categoryId'),
      fulfilmentModes: ['pickup'],
      variants: [{ pricePaise, stock: opts.stock ?? 5 }],
    },
  });
  const photo = await readyPhoto(shop.token);
  await expectStatus(200, 'PUT', `/seller/products/${draft.id}/photos`, {
    token: shop.token,
    body: { mediaIds: [photo] },
  });
  const live = await expectStatus<{ variants: { id: string }[] }>(
    200,
    'POST',
    `/seller/products/${draft.id}/publish`,
    { token: shop.token },
  );
  return { id: draft.id, variantId: live.variants[0]!.id, pricePaise };
}

// ───────────────────────────── Orders and payments ─────────────────────────────

export interface Order {
  buyer: SignedIn;
  orderId: string;
  totalPaise: number;
}

/** Puts `quantity` in the bag and returns the pickup slot the buyer would pick. */
export async function prepareCart(
  buyer: SignedIn,
  product: Product,
  quantity = 1,
): Promise<string> {
  await expectStatus(200, 'PUT', `/cart/items/${product.variantId}`, {
    token: buyer.token,
    body: { quantity },
  });
  const cart = await expectStatus<{ pickupSlots: { start: string }[] }>(200, 'GET', '/cart', {
    token: buyer.token,
  });
  const slot = cart.pickupSlots[1] ?? cart.pickupSlots[0];
  if (!slot) throw new Error('No pickup slot offered');
  return slot.start;
}

/** Checks the bag out for pickup. Returns the raw response. */
export function placeOrder(buyer: SignedIn, totalPaise: number, slotStart: string) {
  return call('POST', '/orders', {
    token: buyer.token,
    idem: true,
    body: { fulfilmentMode: 'pickup', expectedTotalPaise: totalPaise, pickupSlotStart: slotStart },
  });
}

/** Bag + checkout in one go. */
export async function checkout(buyer: SignedIn, product: Product, quantity = 1) {
  const slot = await prepareCart(buyer, product, quantity);
  return placeOrder(buyer, product.pricePaise * quantity, slot);
}

/** An order waiting for payment (stock held). */
export async function unpaidOrder(
  product: Product,
  quantity = 1,
  buyer?: SignedIn,
): Promise<Order> {
  const who = buyer ?? (await person());
  const res = await checkout(who, product, quantity);
  if (res.status !== 201) throw new Error(`checkout → ${res.status} ${JSON.stringify(res.body)}`);
  return { buyer: who, orderId: res.body.id, totalPaise: product.pricePaise * quantity };
}

/** The buyer taps Pay: the API creates the Razorpay order. */
export async function startPayment(order: Order): Promise<string> {
  const res = await expectStatus<{ providerOrderId: string }>(
    201,
    'POST',
    `/orders/${order.orderId}/pay`,
    { token: order.buyer.token, idem: true },
  );
  return res.providerOrderId;
}

/** The buyer pays in the Razorpay sheet; Razorpay sends the webhook `times` times (0 = never). */
export async function payAtRazorpay(
  razorpayOrderId: string,
  webhook: { times?: number; concurrent?: boolean; delayMs?: number } = {},
): Promise<{ payment: { id: string }; eventId: string; statuses: number[] }> {
  return fake('POST', '/_fake/pay', { razorpayOrderId, webhook });
}

export async function orderStatus(order: Order): Promise<string> {
  const o = await expectStatus<{ status: string }>(200, 'GET', `/orders/${order.orderId}`, {
    token: order.buyer.token,
  });
  return o.status;
}

export async function waitForOrderStatus(order: Order, status: string, timeoutMs = 30_000) {
  let last = '';
  await waitFor(
    `order ${order.orderId} to be ${status}`,
    async () => {
      last = await orderStatus(order);
      return last === status;
    },
    timeoutMs,
  ).catch((err: Error) => {
    throw new Error(`${err.message} (last: ${last})`);
  });
}

/** A paid order (webhook delivered, order placed by the worker). */
export async function paidOrder(
  product: Product,
  quantity = 1,
): Promise<Order & { paymentId: string }> {
  const order = await unpaidOrder(product, quantity);
  const providerOrderId = await startPayment(order);
  const paid = await payAtRazorpay(providerOrderId);
  await waitForOrderStatus(order, 'placed');
  return { ...order, paymentId: paid.payment.id };
}

/** A maker action on an order (accept, reject, cancel, preparing, ready, complete). */
export function makerAct(shop: Shop, orderId: string, action: string, body: object = {}) {
  return call('POST', `/seller/orders/${orderId}/${action}`, {
    token: shop.token,
    idem: true,
    body,
  });
}

/** Accept → preparing → ready → handed over with the buyer's pickup code. */
export async function handOver(shop: Shop, order: Order): Promise<void> {
  for (const step of ['accept', 'preparing', 'ready']) {
    const res = await makerAct(shop, order.orderId, step);
    if (res.status !== 200) throw new Error(`${step} → ${res.status} ${JSON.stringify(res.body)}`);
  }
  const { pickupCode } = await expectStatus<{ pickupCode: string }>(
    200,
    'GET',
    `/orders/${order.orderId}`,
    { token: order.buyer.token },
  );
  const done = await makerAct(shop, order.orderId, 'complete', { code: pickupCode });
  if (done.status !== 200)
    throw new Error(`complete → ${done.status} ${JSON.stringify(done.body)}`);
}

export { API_URL };
