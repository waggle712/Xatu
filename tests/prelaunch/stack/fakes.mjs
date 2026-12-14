// Stand-ins for Razorpay and Expo push on the local pre-launch stack. The API talks to this
// server over real HTTP (RAZORPAY_API_URL, EXPO_PUSH_URL), and it sends signed webhooks back to
// the API the way Razorpay does. Nothing here ever touches real money or real phones.
//
// Control endpoints (used only by the pre-launch tests) live under /_fake.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

const PORT = Number(process.env.PORT ?? 4599);
const API_URL = process.env.API_URL ?? 'http://api:3000';
const KEY_ID = process.env.RAZORPAY_KEY_ID ?? '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? '';
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';
const FIXTURES = process.env.FIXTURES_DIR ?? '/fixtures';
const REFUND_DELAY_MS = Number(process.env.REFUND_DELAY_MS ?? 1500);
if (!KEY_ID || !KEY_SECRET || !WEBHOOK_SECRET) {
  throw new Error('fakes need RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET');
}

const id = (prefix) => `${prefix}_${randomBytes(7).toString('hex')}`;
const now = () => Math.floor(Date.now() / 1000);

/** Razorpay state. */
const orders = new Map(); // id → order
const payments = new Map(); // order id → payment[]
const refunds = new Map(); // payment id → refund[]
/** Expo push state. */
const pushes = [];
let pushDown = false;
/** Every webhook delivery attempt, for the tests to inspect. */
const deliveries = [];

function webhookBody(event, p) {
  return readFileSync(join(FIXTURES, `${event}.json`), 'utf8')
    .replaceAll('"__AMOUNT__"', String(p.amount))
    .replaceAll('"__CREATED_AT__"', String(now()))
    .replaceAll('__ORDER_ID__', p.orderId)
    .replaceAll('__PAYMENT_ID__', p.paymentId)
    .replaceAll('__XATU_ORDER_ID__', p.xatuOrderId)
    .replaceAll('__REFUND_ID__', p.refundId ?? '')
    .replaceAll('__RECEIPT__', p.receipt ?? '');
}

/** Delivers one webhook to the API, signed like Razorpay. Same eventId = a duplicate delivery. */
async function deliver(event, p, eventId) {
  const body = webhookBody(event, p);
  const signature = createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
  try {
    const res = await fetch(`${API_URL}/webhooks/razorpay`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': signature,
        'x-razorpay-event-id': eventId,
      },
      body,
    });
    deliveries.push({ event, eventId, status: res.status });
    return res.status;
  } catch (err) {
    deliveries.push({ event, eventId, status: 0, error: String(err) });
    return 0;
  }
}

function paymentWebhookParams(payment) {
  const order = orders.get(payment.order_id);
  return {
    orderId: payment.order_id,
    paymentId: payment.id,
    amount: payment.amount,
    xatuOrderId: order?.notes?.order_id ?? '',
  };
}

function findPayment(paymentId) {
  for (const list of payments.values()) {
    const p = list.find((x) => x.id === paymentId);
    if (p) return p;
  }
  return undefined;
}

function processRefundLater(refund) {
  setTimeout(() => {
    refund.status = 'processed';
    const payment = findPayment(refund.payment_id);
    if (!payment) return;
    void deliver(
      'refund.processed',
      {
        ...paymentWebhookParams(payment),
        amount: refund.amount,
        refundId: refund.id,
        receipt: refund.receipt,
      },
      `evt_${randomBytes(7).toString('hex')}`,
    );
  }, REFUND_DELAY_MS);
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function razorpayAuthorized(req) {
  const expected = Buffer.from(
    `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`,
  );
  const got = Buffer.from(req.headers.authorization ?? '');
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function handle(req, res) {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const path = url.pathname;
  const m = (re) => path.match(re);

  // ───────────── Razorpay API (subset the API uses) ─────────────
  if (path.startsWith('/v1/')) {
    if (!razorpayAuthorized(req)) {
      return send(res, 401, { error: { code: 'BAD_REQUEST_ERROR', description: 'Bad auth' } });
    }
    if (req.method === 'POST' && path === '/v1/orders') {
      const b = await readJson(req);
      const order = {
        id: id('order'),
        amount: b.amount,
        currency: 'INR',
        receipt: b.receipt,
        status: 'created',
        notes: b.notes ?? {},
      };
      orders.set(order.id, order);
      return send(res, 200, order);
    }
    let r;
    if (req.method === 'GET' && (r = m(/^\/v1\/orders\/([^/]+)\/payments$/))) {
      return send(res, 200, { items: payments.get(decodeURIComponent(r[1])) ?? [] });
    }
    if (req.method === 'POST' && (r = m(/^\/v1\/payments\/([^/]+)\/refund$/))) {
      const paymentId = decodeURIComponent(r[1]);
      const b = await readJson(req);
      const existing = refunds.get(paymentId) ?? [];
      if (b.receipt && existing.some((x) => x.receipt === b.receipt)) {
        return send(res, 400, {
          error: {
            code: 'BAD_REQUEST_ERROR',
            description: 'Duplicate receipt found for this refund request',
          },
        });
      }
      const refund = {
        id: id('rfnd'),
        payment_id: paymentId,
        amount: b.amount,
        currency: 'INR',
        receipt: b.receipt ?? null,
        status: 'pending',
      };
      refunds.set(paymentId, [...existing, refund]);
      processRefundLater(refund);
      return send(res, 200, refund);
    }
    if (req.method === 'GET' && (r = m(/^\/v1\/payments\/([^/]+)\/refunds$/))) {
      return send(res, 200, { items: refunds.get(decodeURIComponent(r[1])) ?? [] });
    }
    if (req.method === 'GET' && path === '/v1/settlements/recon/combined') {
      return send(res, 200, { items: [] });
    }
    return send(res, 404, { error: { code: 'NOT_FOUND', description: path } });
  }

  // ───────────── Expo push ─────────────
  if (req.method === 'POST' && path === '/--/api/v2/push/send') {
    const messages = await readJson(req);
    if (pushDown) return send(res, 503, { errors: [{ message: 'Service unavailable' }] });
    const data = messages.map((msg) => {
      pushes.push({ ...msg, at: Date.now() });
      return { status: 'ok', id: id('ticket') };
    });
    return send(res, 200, { data });
  }

  // ───────────── Test controls ─────────────
  if (path === '/_fake/health') return send(res, 200, { ok: true });

  if (req.method === 'POST' && path === '/_fake/pay') {
    // The buyer pays in the Razorpay sheet. `webhook` says what Razorpay then sends:
    // { times } deliveries of the same event (duplicates), after `delayMs`; times 0 = never.
    const b = await readJson(req);
    const order = orders.get(b.razorpayOrderId);
    if (!order) return send(res, 404, { error: 'no such order' });
    const payment = {
      id: id('pay'),
      order_id: order.id,
      amount: b.amount ?? order.amount,
      currency: 'INR',
      status: b.status ?? 'captured',
      created_at: now(),
    };
    payments.set(order.id, [...(payments.get(order.id) ?? []), payment]);
    const times = b.webhook?.times ?? 1;
    const eventId = `evt_${randomBytes(7).toString('hex')}`;
    const event = payment.status === 'failed' ? 'payment.failed' : 'payment.captured';
    const statuses = [];
    if (b.webhook?.delayMs) await sleep(b.webhook.delayMs);
    if (b.webhook?.concurrent) {
      statuses.push(
        ...(await Promise.all(
          Array.from({ length: times }, () =>
            deliver(event, paymentWebhookParams(payment), eventId),
          ),
        )),
      );
    } else {
      for (let i = 0; i < times; i++) {
        statuses.push(await deliver(event, paymentWebhookParams(payment), eventId));
      }
    }
    return send(res, 200, { payment, eventId, statuses });
  }

  if (req.method === 'POST' && path === '/_fake/webhook') {
    // Sends (or re-sends) the webhook for an existing payment, e.g. one that arrives late.
    const b = await readJson(req);
    const payment = findPayment(b.paymentId);
    if (!payment) return send(res, 404, { error: 'no such payment' });
    const status = await deliver(
      b.event ?? 'payment.captured',
      paymentWebhookParams(payment),
      b.eventId ?? `evt_${randomBytes(7).toString('hex')}`,
    );
    return send(res, 200, { status });
  }

  if (req.method === 'POST' && path === '/_fake/push') {
    const b = await readJson(req);
    pushDown = !!b.down;
    return send(res, 200, { down: pushDown });
  }

  if (req.method === 'GET' && path === '/_fake/state') {
    const to = url.searchParams.get('pushTo');
    return send(res, 200, {
      orders: [...orders.values()],
      payments: Object.fromEntries(payments),
      refunds: Object.fromEntries(refunds),
      pushes: to ? pushes.filter((p) => p.to === to) : pushes,
      pushDown,
      deliveries,
    });
  }

  return send(res, 404, { error: 'not found' });
}

createServer((req, res) => {
  handle(req, res).catch((err) => send(res, 500, { error: String(err) }));
}).listen(PORT, () => console.log(`fakes listening on ${PORT}`));
