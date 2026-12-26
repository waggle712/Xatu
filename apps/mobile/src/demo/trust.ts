import {
  DISPUTE_SELLER_RESPONSE_HOURS,
  DISPUTE_WINDOW_HOURS,
  type DisputeView,
  GRIEVANCE_ACK_HOURS,
  GRIEVANCE_RESOLVE_DAYS,
  type GrievanceView,
  type KycView,
  type OrderView,
  type RatingSummary,
  type ReviewView,
} from '@xatu/shared';
import { DEMO_PRODUCTS, makerByHandle, productById } from './fixtures';

/**
 * Demo trust data (prompt 19): reviews, disputes, grievances and KYC, in memory. Sample reviews
 * stand in for the fixture review counts; anything the tester writes is added on top.
 */
type Err = (status: number, code: string, message: string) => Error;

interface TrustState {
  reviews: (ReviewView & { productId: string; maker: string; orderItemId: string })[];
  disputes: Map<string, DisputeView>;
  grievances: GrievanceView[];
  kyc: KycView;
}

const SAMPLES = [
  { name: 'Lakshmi', rating: 5, body: 'Fresh, beautifully packed and on time. Will order again.' },
  { name: 'Arun', rating: 5, body: 'Tasted just like home. The maker was very kind on chat.' },
  { name: 'Divya', rating: 4, body: 'Lovely quality. Pickup took a few minutes but worth it.' },
];

const emptyKyc = (fssaiRequired: boolean): KycView => ({
  status: 'not_started',
  legalName: null,
  panLast4: null,
  panVerified: false,
  bankLast4: null,
  bankIfsc: null,
  fssaiRequired,
  payoutDetailsRequired: true,
  fssaiNumber: null,
  fssaiValidUntil: null,
  rejectionReason: null,
  submittedAt: null,
  reviewedAt: null,
});

export function freshTrust(): TrustState {
  return { reviews: [], disputes: new Map(), grievances: [], kyc: emptyKyc(false) };
}

const iso = (ms: number) => new Date(ms).toISOString();

function samples(seed: string, title: string, count: number): ReviewView[] {
  return SAMPLES.slice(0, Math.min(3, count)).map((s, i) => ({
    id: `00000000-0000-4000-8000-${(seed.length * 97 + i).toString(16).padStart(12, '0')}`,
    rating: s.rating,
    body: s.body,
    photos: [],
    buyerName: s.name,
    productTitle: title,
    reply: null,
    createdAt: iso(Date.now() - (i + 2) * 86_400_000),
  }));
}

function summaryOf(
  base: { rating: number; reviews: number } | null,
  own: ReviewView[],
): RatingSummary {
  const count = (base?.reviews ?? 0) + own.length;
  if (count === 0) return { average: null, count: 0 };
  const total = (base ? base.rating * base.reviews : 0) + own.reduce((n, r) => n + r.rating, 0);
  return { average: Math.round((total / count) * 10) / 10, count };
}

const strip = ({
  productId: _p,
  maker: _m,
  orderItemId: _o,
  ...r
}: TrustState['reviews'][number]) => r;

/** Answers trust paths, or returns undefined when the path isn't one of them. */
export function trustRequest(
  t: TrustState,
  ctx: {
    method: string;
    seg: string[];
    query: URLSearchParams;
    body: Record<string, unknown> | undefined;
    is: (m: 'GET' | 'POST' | 'PUT', pattern: string) => boolean;
    err: Err;
    newId: (kind: string) => string;
    order: (id: string) => OrderView | null;
    allOrders: () => OrderView[];
    setOrderStatus: (id: string, status: OrderView['status']) => void;
    imageUrl: (mediaId: string) => string | null;
    myHandle: () => string | null;
    myFirstName: () => string;
    shopIsFood: () => boolean;
  },
): { value: unknown } | undefined {
  const { is, seg, body, err } = ctx;

  // ── Reviews ──
  if (is('GET', '/products/:id/reviews')) {
    const p = productById(seg[1]!);
    const own = t.reviews.filter((r) => r.productId === seg[1]).map(strip);
    const base = p ? { rating: p.rating, reviews: p.reviews } : null;
    return {
      value: {
        summary: summaryOf(base, own),
        items: [...own, ...(p ? samples(p.key, p.title, p.reviews) : [])],
        nextCursor: null,
      },
    };
  }
  if (is('GET', '/shops/:handle/reviews')) {
    const m = makerByHandle(seg[1]!);
    const own = t.reviews.filter((r) => r.maker === seg[1]).map(strip);
    const first = DEMO_PRODUCTS.find((p) => p.maker === seg[1]);
    return {
      value: {
        summary: summaryOf(m ? { rating: m.rating, reviews: m.reviews } : null, own),
        items: [...own, ...(m ? samples(m.handle, first?.title ?? '', m.reviews) : [])],
        nextCursor: null,
      },
    };
  }
  if (is('GET', '/me/reviews')) {
    const ids = (ctx.query.get('items') ?? '').split(',');
    return {
      value: {
        items: t.reviews
          .filter((r) => ids.includes(r.orderItemId))
          .map((r) => ({ ...strip(r), orderItemId: r.orderItemId })),
      },
    };
  }
  if (is('POST', '/reviews')) {
    const itemId = String(body?.orderItemId ?? '');
    if (t.reviews.some((r) => r.orderItemId === itemId)) {
      throw err(409, 'review_exists', 'You already reviewed this item.');
    }
    const o = ctx.allOrders().find((x) => x.items.some((i) => i.id === itemId));
    const found = o ? { o, i: o.items.find((x) => x.id === itemId)! } : null;
    if (!found) throw err(404, 'order_item_not_found', 'This item is not available.');
    if (!['completed', 'partially_refunded'].includes(found.o.status)) {
      throw err(422, 'review_not_allowed', 'You can review an order after you have received it.');
    }
    const photos = ((body?.photoMediaIds as string[] | undefined) ?? []).flatMap((id) => {
      const url = ctx.imageUrl(id);
      return url ? [{ url, width: 800, height: 800 }] : [];
    });
    const review = {
      id: ctx.newId('review'),
      rating: Number(body?.rating ?? 5),
      body: typeof body?.body === 'string' && body.body ? body.body : null,
      photos,
      buyerName: ctx.myFirstName(),
      productTitle: found.i.title,
      reply: null,
      createdAt: iso(Date.now()),
      productId: found.i.productId,
      maker: found.o.seller.handle,
      orderItemId: itemId,
    };
    t.reviews.unshift(review);
    return { value: strip(review) };
  }
  if (is('POST', '/reviews/:id/reply')) {
    const r = t.reviews.find((x) => x.id === seg[1]);
    if (!r || r.maker !== ctx.myHandle()) {
      throw err(404, 'review_not_found', 'This review is not available.');
    }
    if (r.reply) throw err(409, 'review_already_replied', 'You already replied to this review.');
    r.reply = { body: String(body?.body ?? ''), at: iso(Date.now()) };
    return { value: strip(r) };
  }

  // ── Disputes ──
  if (seg[0] === 'orders' && seg[2] === 'dispute') {
    const orderId = seg[1]!;
    const o = ctx.order(orderId);
    const d = t.disputes.get(orderId);
    if (is('GET', '/orders/:id/dispute')) {
      if (!d) throw err(404, 'dispute_not_found', 'This case is not available.');
      return { value: d };
    }
    if (is('POST', '/orders/:id/dispute')) {
      if (!o) throw err(404, 'dispute_not_found', 'This case is not available.');
      if (d) throw err(409, 'dispute_exists', 'A problem was already reported on this order.');
      const done = [...o.timeline].reverse().find((s) => s.status === 'completed');
      if (
        o.status !== 'completed' ||
        !done ||
        Date.now() - new Date(done.at).getTime() >= DISPUTE_WINDOW_HOURS * 3600_000
      ) {
        throw err(422, 'dispute_window_closed', 'The time to report a problem has passed.');
      }
      const photos = ((body?.evidenceMediaIds as string[] | undefined) ?? []).flatMap((id) => {
        const url = ctx.imageUrl(id);
        return url ? [{ url, width: 800, height: 800 }] : [];
      });
      const view: DisputeView = {
        id: ctx.newId('dispute'),
        orderId,
        status: 'awaiting_seller',
        reason: (body?.reason as DisputeView['reason']) ?? 'other',
        description: String(body?.description ?? ''),
        evidence: photos,
        sellerResponse: null,
        sellerEvidence: [],
        respondBy: iso(Date.now() + DISPUTE_SELLER_RESPONSE_HOURS * 3600_000),
        decision: null,
        refundPaise: null,
        createdAt: iso(Date.now()),
      };
      t.disputes.set(orderId, view);
      ctx.setOrderStatus(orderId, 'in_dispute');
      return { value: view };
    }
    if (is('POST', '/orders/:id/dispute/respond')) {
      if (!d) throw err(404, 'dispute_not_found', 'This case is not available.');
      if (d.status !== 'awaiting_seller') {
        throw err(409, 'dispute_response_closed', 'This case is no longer waiting for you.');
      }
      d.status = 'under_review';
      d.sellerResponse = String(body?.response ?? '');
      return { value: d };
    }
    if (is('POST', '/orders/:id/dispute/withdraw')) {
      if (!d) throw err(404, 'dispute_not_found', 'This case is not available.');
      if (d.status !== 'awaiting_seller' && d.status !== 'under_review') {
        throw err(409, 'dispute_decided', 'This case was already decided.');
      }
      d.status = 'withdrawn';
      ctx.setOrderStatus(orderId, 'completed');
      return { value: d };
    }
  }

  // ── Grievances ──
  if (is('GET', '/grievance-officer')) {
    return {
      value: {
        name: '',
        designation: 'Grievance Officer',
        email: '',
        phone: '',
        address: '',
        configured: false,
      },
    };
  }
  if (is('GET', '/me/grievances')) return { value: { items: t.grievances } };
  if (is('POST', '/grievances')) {
    const now = Date.now();
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
      .format(new Date(now))
      .replaceAll('-', '');
    const g: GrievanceView = {
      id: ctx.newId('grievance'),
      ticket: `GRV-${ymd}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      category: body?.category as GrievanceView['category'],
      description: String(body?.description ?? ''),
      status: 'open',
      acknowledgeBy: iso(now + GRIEVANCE_ACK_HOURS * 3600_000),
      resolveBy: iso(now + GRIEVANCE_RESOLVE_DAYS * 86_400_000),
      acknowledgedAt: null,
      resolvedAt: null,
      resolution: null,
      createdAt: iso(now),
    };
    t.grievances.unshift(g);
    return { value: g };
  }

  // ── KYC (demo: any well-formed details are "verified" and approved a moment later) ──
  if (is('GET', '/seller/kyc')) {
    t.kyc.fssaiRequired = ctx.shopIsFood();
    return { value: t.kyc };
  }
  if (is('PUT', '/seller/kyc')) {
    const pan = String(body?.pan ?? '');
    const account = String(body?.bankAccountNumber ?? '');
    t.kyc = {
      ...t.kyc,
      status: 'submitted',
      legalName: String(body?.legalName ?? ''),
      panLast4: pan.slice(-4),
      panVerified: true,
      bankLast4: account.slice(-4),
      bankIfsc: String(body?.ifsc ?? ''),
      fssaiNumber: (body?.fssaiNumber as string | undefined) ?? null,
      fssaiValidUntil: (body?.fssaiValidUntil as string | undefined) ?? null,
      rejectionReason: null,
      submittedAt: iso(Date.now()),
      reviewedAt: null,
    };
    // Shows the whole journey in the demo: approved after 20 seconds.
    const kyc = t.kyc;
    setTimeout(() => {
      if (t.kyc === kyc) t.kyc = { ...kyc, status: 'approved', reviewedAt: iso(Date.now()) };
    }, 20_000);
    return { value: t.kyc };
  }
  return undefined;
}
