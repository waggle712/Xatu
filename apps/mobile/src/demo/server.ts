import {
  FLAG_KEYS,
  flagDefault,
  type Address,
  type AuthSession,
  type Cart,
  type CartLine,
  type ChatMessage,
  type FeedItem,
  type FollowedShop,
  type HomePage,
  type HomeSectionKey,
  type Image,
  type Me,
  type MediaAsset,
  type MyShop,
  type NotificationTemplate,
  type NotificationView,
  type OrderStatus,
  type OrderView,
  type PaymentView,
  type ProductCard,
  type PublicProduct,
  type PublicShop,
  type SavedProductCard,
  type SellerOrderView,
  type SellerProduct,
  type SellerProductCard,
  type StartPayment,
  maskContacts,
  pickupSlots,
  publishProblems,
  renderNotification,
  respondBy,
  consentPurposeSchema,
  consentVersion,
  DELETION_COOLING_OFF_DAYS,
  REQUIRED_CONSENTS,
} from '@xatu/shared';
import { DEMO_OTP } from './config';
import { freshTrust, trustRequest } from './trust';
import {
  categoryBySlug,
  DEMO_CATEGORIES,
  DEMO_MAKERS,
  DEMO_PRODUCTS,
  type DemoMaker,
  type DemoProduct,
  demoImage,
  makerByHandle,
  productById,
  productByKey,
  productId,
  uuidFor,
  variantId,
} from './fixtures';

/**
 * The demo backend: answers the app's API calls from in-memory state, so a UI testing build
 * works with no server. Same request paths and response shapes as the real API (typed with the
 * shared schemas). Nothing here moves money or reaches anyone: payments are simulated.
 */

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Thrown for API-style errors; api.ts turns it into ApiRequestError. */
export class DemoError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

// ───────────────────────────── State ─────────────────────────────

interface DemoOrder {
  view: OrderView;
  placedAt: number | null;
  paymentId: string | null;
  sellerUserView: boolean;
}

interface State {
  me: Me | null;
  /** Optional consents turned on in the demo (prompt 21). */
  consents: Set<string>;
  /** Auto-follow after a first order (prompt 24). */
  autoFollow?: boolean;
  cart: { maker: string | null; lines: { variantId: string; quantity: number }[] };
  saved: Set<string>;
  following: Set<string>;
  addresses: Address[];
  orders: DemoOrder[];
  notifications: NotificationView[];
  chats: Map<string, ChatMessage[]>;
  payments: Map<string, PaymentView>;
  uploads: Map<string, string>;
  shop: MyShop | null;
  products: SellerProduct[];
  sellerOrders: SellerOrderView[];
  trust: ReturnType<typeof freshTrust>;
}

let seq = 0;
const newId = (kind: string) => uuidFor(`${kind}:${Date.now()}:${++seq}:${Math.random()}`);
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (minutes: number) => Date.now() - minutes * 60_000;

function freshState(): State {
  return {
    me: null,
    consents: new Set(),
    cart: { maker: null, lines: [] },
    saved: new Set([
      productId('fudgy-brownies'),
      productId('temple-jhumkas'),
      productId('plum-cake'),
    ]),
    following: new Set(['priyas_bakes', 'sweet_crumbs']),
    addresses: [],
    orders: [],
    notifications: [],
    chats: new Map(),
    payments: new Map(),
    uploads: new Map(),
    shop: null,
    products: [],
    sellerOrders: [],
    trust: freshTrust(),
  };
}

let state = freshState();

// ───────────────────────────── Views ─────────────────────────────

const lowest = (p: DemoProduct) => Math.min(...p.variants.map((x) => x.pricePaise));

function feedItem(p: DemoProduct): FeedItem {
  const m = makerByHandle(p.maker)!;
  return {
    id: productId(p.key),
    title: p.title,
    titleTa: p.titleTa,
    description: p.description,
    descriptionTa: p.descriptionTa,
    fromPricePaise: lowest(p),
    hasOptions: p.variants.length > 1,
    inStock: p.variants.some((x) => x.stock > 0),
    madeToOrder: p.madeToOrder,
    photo: demoImage(p.photo),
    maker: makerSummary(m),
    distanceKm: m.distanceKm,
    rating: { average: p.rating, count: p.reviews },
    ...(p.variants.length === 1 && !p.madeToOrder && p.variants[0]!.stock > 0
      ? { quickAddVariantId: variantId(p.key, p.variants[0]!.key) }
      : {}),
  };
}

/** The same sort and filters as the real feed and search. */
function refineDemo(items: FeedItem[], q: URLSearchParams): FeedItem[] {
  const min = Number(q.get('minPaise') ?? 0);
  const max = Number(q.get('maxPaise') ?? Number.POSITIVE_INFINITY);
  const list = items.filter(
    (i) =>
      i.fromPricePaise >= min &&
      i.fromPricePaise <= max &&
      (q.get('inStock') !== 'true' || i.inStock) &&
      (q.get('verified') !== 'true' || i.maker.verified),
  );
  const by: Record<string, (a: FeedItem, b: FeedItem) => number> = {
    price_low: (a, b) => a.fromPricePaise - b.fromPricePaise,
    price_high: (a, b) => b.fromPricePaise - a.fromPricePaise,
    rating: (a, b) => (b.rating?.average ?? 0) - (a.rating?.average ?? 0),
    nearest: (a, b) => a.distanceKm - b.distanceKm,
    newest: () => 0,
  };
  return list.sort(by[q.get('sort') ?? 'nearest']);
}

const makerSummary = (m: DemoMaker) => ({
  handle: m.handle,
  businessName: m.businessName,
  verified: m.verified,
  areaName: m.areaName,
  city: 'Trichy',
});

function productCard(p: DemoProduct): ProductCard {
  return {
    id: productId(p.key),
    title: p.title,
    titleTa: p.titleTa,
    fromPricePaise: lowest(p),
    hasOptions: p.variants.length > 1,
    inStock: p.variants.some((x) => x.stock > 0),
    madeToOrder: p.madeToOrder,
    photo: demoImage(p.photo),
  };
}

function publicProduct(p: DemoProduct): PublicProduct {
  const m = makerByHandle(p.maker)!;
  const c = categoryBySlug(p.category);
  return {
    id: productId(p.key),
    title: p.title,
    titleTa: p.titleTa,
    description: p.description,
    descriptionTa: p.descriptionTa,
    category: { slug: c.slug, nameEn: c.nameEn, nameTa: c.nameTa },
    madeToOrder: p.madeToOrder,
    leadTimeDays: p.leadTimeDays,
    fulfilmentModes: m.localDelivery ? ['pickup', 'local_delivery'] : ['pickup'],
    variants: p.variants.map((x) => ({
      id: variantId(p.key, x.key),
      label: x.label,
      labelTa: x.labelTa,
      attributes: {},
      pricePaise: x.pricePaise,
      stock: x.stock,
    })),
    photos: [demoImage(p.photo)],
    maker: { ...makerSummary(m), acceptingOrders: true },
  };
}

function publicShop(m: DemoMaker): PublicShop {
  const c = categoryBySlug(m.category);
  return {
    handle: m.handle,
    businessName: m.businessName,
    category: { slug: c.slug, nameEn: c.nameEn, nameTa: c.nameTa },
    storyEn: m.storyEn,
    storyTa: m.storyTa,
    areaName: m.areaName,
    city: 'Trichy',
    approximateLocation: m.location,
    openingHours: m.hours,
    pickupAvailable: true,
    localDelivery: m.localDelivery,
    cover: m.cover ? demoImage(m.cover) : null,
    status: 'active',
    verified: m.verified,
    liveProductCount: DEMO_PRODUCTS.filter((p) => p.maker === m.handle).length,
    completedOrderCount: m.completedOrders,
    followerCount: m.followers + (state.following.has(m.handle) ? 1 : 0),
  };
}

function findVariant(
  id: string,
): { product: DemoProduct; variant: DemoProduct['variants'][number] } | null {
  for (const p of DEMO_PRODUCTS) {
    const x = p.variants.find((vv) => variantId(p.key, vv.key) === id);
    if (x) return { product: p, variant: x };
  }
  return null;
}

function cartView(): Cart {
  const m = state.cart.maker ? makerByHandle(state.cart.maker) : null;
  if (!m || state.cart.lines.length === 0) {
    return { seller: null, lines: [], subtotalPaise: 0, pickupSlots: [], options: [] };
  }
  const lines: CartLine[] = state.cart.lines.map((l) => {
    const f = findVariant(l.variantId)!;
    return {
      variantId: l.variantId,
      productId: productId(f.product.key),
      title: f.product.title,
      titleTa: f.product.titleTa,
      variantLabel: f.variant.label,
      variantLabelTa: f.variant.labelTa,
      unitPricePaise: f.variant.pricePaise,
      quantity: l.quantity,
      photo: demoImage(f.product.photo),
      available: f.variant.stock,
      problem: f.variant.stock < l.quantity ? 'not_enough_stock' : null,
    };
  });
  const subtotal = lines.reduce((n, l) => n + l.unitPricePaise * l.quantity, 0);
  const lead = Math.max(
    0,
    ...state.cart.lines.map((l) => findVariant(l.variantId)!.product.leadTimeDays ?? 0),
  );
  const slots = pickupSlots({ hours: m.hours, now: new Date(), leadTimeDays: lead });
  return {
    seller: {
      handle: m.handle,
      businessName: m.businessName,
      areaName: m.areaName,
      city: 'Trichy',
      acceptingOrders: true,
    },
    lines,
    subtotalPaise: subtotal,
    pickupSlots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })),
    options: [
      { mode: 'pickup' as const, deliveryFeePaise: 0, totalPaise: subtotal },
      ...(m.localDelivery
        ? [
            {
              mode: 'local_delivery' as const,
              deliveryFeePaise: m.deliveryFeePaise,
              totalPaise: subtotal + m.deliveryFeePaise,
            },
          ]
        : []),
    ],
  };
}

function savedCard(p: DemoProduct): SavedProductCard {
  const m = makerByHandle(p.maker)!;
  return {
    ...productCard(p),
    maker: { handle: m.handle, businessName: m.businessName, verified: m.verified },
  };
}

function followedShop(m: DemoMaker): FollowedShop {
  return { ...makerSummary(m), cover: m.cover ? demoImage(m.cover) : null, acceptingOrders: true };
}

// ───────────────────────────── Orders ─────────────────────────────

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const orderCode = () =>
  `VR-${Array.from({ length: 5 }, () => CODE[Math.floor(Math.random() * CODE.length)]).join('')}`;

function itemsFor(lines: { key: string; variant: string; quantity: number }[]): OrderView['items'] {
  return lines.map((l) => {
    const p = productByKey(l.key);
    const x = p.variants.find((vv) => vv.key === l.variant)!;
    return {
      id: newId('item'),
      productId: productId(p.key),
      variantId: variantId(p.key, x.key),
      title: p.title,
      titleTa: p.titleTa,
      variantLabel: x.label,
      unitPricePaise: x.pricePaise,
      quantity: l.quantity,
      lineTotalPaise: x.pricePaise * l.quantity,
      photo: demoImage(p.photo),
    };
  });
}

function makeOrder(input: {
  maker: DemoMaker;
  items: OrderView['items'];
  mode: 'pickup' | 'local_delivery';
  address: Address | null;
  slot: { start: string; end: string } | null;
  status: OrderStatus;
  timeline: { status: OrderStatus; at: string }[];
  createdAt: number;
}): OrderView {
  const subtotal = input.items.reduce((n, i) => n + i.lineTotalPaise, 0);
  const fee = input.mode === 'local_delivery' ? input.maker.deliveryFeePaise : 0;
  return {
    id: newId('order'),
    code: orderCode(),
    status: input.status,
    fulfilmentMode: input.mode,
    seller: {
      handle: input.maker.handle,
      businessName: input.maker.businessName,
      areaName: input.maker.areaName,
      city: 'Trichy',
    },
    items: input.items,
    subtotalPaise: subtotal,
    deliveryFeePaise: fee,
    totalPaise: subtotal + fee,
    address: input.address
      ? {
          name: input.address.name,
          phone: input.address.phone,
          line1: input.address.line1,
          line2: input.address.line2,
          landmark: input.address.landmark,
          city: input.address.city,
          state: input.address.state,
          pincode: input.address.pincode,
        }
      : null,
    expiresAt: input.status === 'awaiting_payment' ? iso(input.createdAt + 15 * 60_000) : null,
    createdAt: iso(input.createdAt),
    pickupSlot: input.slot,
    scheduledFor: null,
    respondBy: null,
    timeline: input.timeline,
    pickupCode: null,
    pickupPlace: null,
    canCancel: input.status === 'awaiting_payment' || input.status === 'placed',
  };
}

/** Paid demo orders move on by themselves so tracking can be demonstrated. */
const STEPS: { after: number; to: OrderStatus }[] = [
  { after: 12_000, to: 'accepted' },
  { after: 30_000, to: 'preparing' },
  { after: 50_000, to: 'ready_for_pickup' },
];

function advance(o: DemoOrder): void {
  if (!o.placedAt) return;
  const v = o.view;
  for (const step of STEPS) {
    const to =
      step.to === 'ready_for_pickup' && v.fulfilmentMode === 'local_delivery'
        ? 'out_for_delivery'
        : step.to;
    if (Date.now() - o.placedAt < step.after || v.timeline.some((t) => t.status === to)) continue;
    if (['cancelled_by_buyer', 'cancelled_by_seller', 'completed'].includes(v.status)) return;
    v.status = to;
    v.timeline.push({ status: to, at: iso(o.placedAt + step.after) });
    v.canCancel = false;
    v.respondBy = null;
    if (to === 'accepted') {
      v.pickupCode = String(100000 + Math.floor(Math.random() * 900000));
      const m = makerByHandle(v.seller.handle);
      if (v.fulfilmentMode === 'pickup') {
        v.pickupPlace = {
          addressLine: `${m?.areaName ?? 'Trichy'} main road, near the bus stop`,
          landmark: 'Green gate, first floor',
        };
      }
      notify('order_accepted_for_buyer', { shop: v.seller.businessName, code: v.code }, v.id);
    }
    if (to === 'ready_for_pickup')
      notify('order_ready_for_buyer', { shop: v.seller.businessName, code: v.code }, v.id);
    if (to === 'out_for_delivery')
      notify(
        'order_out_for_delivery_for_buyer',
        { shop: v.seller.businessName, code: v.code },
        v.id,
      );
  }
}

function notify(
  template: NotificationTemplate,
  params: Record<string, string>,
  orderId: string | null,
): void {
  const lang = state.me?.language ?? 'en';
  const t = renderNotification(template, lang, params);
  state.notifications.unshift({
    id: newId('note'),
    template,
    title: t.title,
    body: t.body,
    orderId,
    read: false,
    createdAt: iso(Date.now()),
  });
}

function seedBuyer(): void {
  const priya = makerByHandle('priyas_bakes')!;
  const sweet = makerByHandle('sweet_crumbs')!;
  const nila = makerByHandle('nila_naturals')!;
  const tl = (start: number, steps: OrderStatus[]) =>
    steps.map((status, i) => ({ status, at: iso(start + i * 25 * 60_000) }));
  const done = (maker: DemoMaker, items: OrderView['items'], start: number) => ({
    view: makeOrder({
      maker,
      items,
      mode: 'pickup',
      address: null,
      slot: { start: iso(start + 5 * 3600_000), end: iso(start + 6 * 3600_000) },
      status: 'completed',
      timeline: tl(start, [
        'awaiting_payment',
        'placed',
        'accepted',
        'preparing',
        'ready_for_pickup',
        'completed',
      ]),
      createdAt: start,
    }),
    placedAt: null,
    paymentId: null,
    sellerUserView: false,
  });
  const cancelled = {
    view: makeOrder({
      maker: sweet,
      items: itemsFor([{ key: 'fudgy-brownies', variant: '4', quantity: 1 }]),
      mode: 'pickup',
      address: null,
      slot: null,
      status: 'cancelled_by_buyer',
      timeline: tl(ago(60 * 24 * 5), ['awaiting_payment', 'cancelled_by_buyer']),
      createdAt: ago(60 * 24 * 5),
    }),
    placedAt: null,
    paymentId: null,
    sellerUserView: false,
  };
  state.orders = [
    done(
      priya,
      itemsFor([{ key: 'choco-truffle-cake', variant: '500g', quantity: 1 }]),
      ago(60 * 24 * 3),
    ),
    cancelled,
    done(
      nila,
      itemsFor([
        { key: 'strawberry-jam', variant: '250g', quantity: 1 },
        { key: 'mango-jam', variant: '250g', quantity: 1 },
        { key: 'lavender-soap', variant: '100g', quantity: 2 },
      ]),
      ago(60 * 24 * 8),
    ),
  ];
  const lang = state.me?.language ?? 'en';
  const say = (en: [string, string], ta: [string, string]) => (lang === 'ta' ? ta : en);
  const extra = (
    title: string,
    body: string,
    minutes: number,
    template: string,
    orderId: string | null,
  ) => ({
    id: newId('note'),
    template,
    title,
    body,
    orderId,
    read: minutes > 60,
    createdAt: iso(ago(minutes)),
  });
  const [rt, rb] = say(
    [
      'Review your order',
      'How was your order from Priya’s Bakes? Share your feedback and support the maker.',
    ],
    [
      'உங்கள் ஆர்டரை மதிப்பிடுங்கள்',
      'Priya’s Bakes ஆர்டர் எப்படி இருந்தது? உங்கள் கருத்தைப் பகிருங்கள்.',
    ],
  );
  const [nt, nb] = say(
    [
      'New maker on Varor',
      'Say hello to Aroma Treats: rich plum cakes and tea-time bakes from Karumandapam.',
    ],
    [
      'Varor-இல் புதிய தயாரிப்பாளர்',
      'Aroma Treats-ஐ வரவேற்போம்: கருமண்டபத்திலிருந்து பிளம் கேக்குகள்.',
    ],
  );
  state.notifications = [
    extra(rt, rb, 60 * 20, 'review_request', state.orders[0]!.view.id),
    extra(nt, nb, 60 * 26, 'new_maker', null),
  ];
  state.addresses = [
    {
      id: newId('address'),
      name: state.me?.name ?? 'Lakshmi R',
      phone: state.me?.phone ?? '+919876543210',
      line1: 'No. 12, 3rd Cross Street, Edamalaipatti Pudur',
      line2: null,
      landmark: 'Near the ration shop',
      city: 'Trichy',
      state: 'Tamil Nadu',
      pincode: '620012',
      isDefault: true,
    },
  ];
}

// ───────────────────────────── Maker side ─────────────────────────────

function sellerView(o: OrderView, buyer: string): SellerOrderView {
  const actions: SellerOrderView['actions'] =
    o.status === 'placed'
      ? ['accept', 'reject']
      : o.status === 'accepted'
        ? ['preparing', 'cancel']
        : o.status === 'preparing'
          ? ['ready', 'cancel']
          : o.status === 'ready_for_pickup' || o.status === 'out_for_delivery'
            ? ['complete', 'cancel']
            : [];
  void buyer;
  const { pickupCode: _c, pickupPlace: _p, canCancel: _x, expiresAt: _e, gift: _g, ...rest } = o;
  return { ...rest, deliveryPincode: o.address?.pincode ?? null, actions };
}

function seedSellerOrders(shop: MyShop): void {
  const now = Date.now();
  const mk = (
    title: string,
    rupees: number,
    photo: DemoProduct['photo'],
    status: OrderStatus,
    minutes: number,
  ) => {
    const start = now - minutes * 60_000;
    const steps: OrderStatus[] = [
      'awaiting_payment',
      'placed',
      ...(status === 'placed' ? [] : ['accepted' as const]),
    ];
    const view = makeOrder({
      maker: {
        ...DEMO_MAKERS[0]!,
        handle: shop.handle,
        businessName: shop.businessName,
        areaName: shop.areaName ?? 'Trichy',
      },
      items: [
        {
          id: uuidFor(`seller-item:${title}`),
          productId: uuidFor(`seller-product:${title}`),
          variantId: uuidFor(`seller-variant:${title}`),
          title,
          titleTa: null,
          variantLabel: null,
          unitPricePaise: rupees * 100,
          quantity: 1,
          lineTotalPaise: rupees * 100,
          photo: demoImage(photo),
        },
      ],
      mode: 'pickup',
      address: null,
      slot: { start: iso(now + 26 * 3600_000), end: iso(now + 27 * 3600_000) },
      status,
      timeline: steps.map((s, i) => ({ status: s, at: iso(start + i * 60_000) })),
      createdAt: start,
    });
    view.respondBy = status === 'placed' ? respondBy(new Date(start)).toISOString() : null;
    view.pickupCode = status === 'placed' ? null : '482915';
    return view;
  };
  state.sellerOrders = [
    sellerView(
      mk('Chocolate Truffle Cake (500 g)', 899, 'p-choco-truffle-cake', 'placed', 4),
      'Karthik S',
    ),
    sellerView(mk('Choco Walnut Brownies', 349, 'p-walnut-brownies', 'placed', 18), 'Divya M'),
    sellerView(
      mk('Strawberry Vanilla Cake', 799, 'p-strawberry-vanilla-cake', 'accepted', 95),
      'Arun K',
    ),
  ];
  // The demo hand-over code for the accepted order.
  demoSellerCodes.set(state.sellerOrders[2]!.id, '482915');
}

const demoSellerCodes = new Map<string, string>();

function sellerProductCard(p: SellerProduct): SellerProductCard {
  return {
    id: p.id,
    title: p.title,
    titleTa: p.titleTa,
    fromPricePaise: p.variants.length ? Math.min(...p.variants.map((x) => x.pricePaise)) : 0,
    hasOptions: p.variants.length > 1,
    inStock: p.variants.some((x) => x.stock > 0),
    madeToOrder: p.madeToOrder,
    photo: p.photos[0] ?? null,
    status: p.status,
    moderationStatus: p.moderationStatus,
    totalStock: p.variants.reduce((n, x) => n + x.stock, 0),
  };
}

function withProblems(p: SellerProduct): SellerProduct {
  return {
    ...p,
    publishProblems: publishProblems({
      photoCount: p.photos.length,
      title: p.title,
      categoryId: p.categoryId,
      variants: p.variants,
      madeToOrder: p.madeToOrder,
      leadTimeDays: p.leadTimeDays,
      fulfilmentModes: p.fulfilmentModes,
    }),
    updatedAt: iso(Date.now()),
  };
}

/** A photo taken in the demo stays on the phone; its file URI is the image. */
export function demoRegisterUpload(mediaId: string, uri: string): void {
  state.uploads.set(mediaId, uri);
}

function uploadedImage(id: string): Image | null {
  const uri = state.uploads.get(id);
  return uri
    ? {
        id,
        width: 1200,
        height: 1200,
        blurhash: 'L9Ms@[IU00of~qWBxuRj00t7?bWB',
        urls: { thumb: uri, card: uri, full: uri },
      }
    : null;
}

// ───────────────────────────── Payments (simulated) ─────────────────────────────

/** Called by the demo payment sheet. Success places the order; failure leaves it unpaid. */
export function demoCompletePayment(paymentId: string, success: boolean): void {
  const pay = state.payments.get(paymentId);
  if (!pay) return;
  if (!success) {
    pay.status = 'failed';
    return;
  }
  pay.status = 'verified';
  const o = state.orders.find((x) => x.view.id === pay.orderId);
  if (!o || o.view.status !== 'awaiting_payment') return;
  const now = Date.now();
  o.placedAt = now;
  o.view.status = 'placed';
  o.view.expiresAt = null;
  o.view.respondBy = respondBy(new Date(now)).toISOString();
  o.view.timeline.push({ status: 'placed', at: iso(now) });
}

// ───────────────────────────── Router ─────────────────────────────

const ok = <T>(v: T) => v;
const notFound = () => new DemoError(404, 'not_found', 'This is not available.');

function requireMe(): Me {
  if (!state.me) throw new DemoError(401, 'unauthorized', 'Please sign in again.');
  return state.me;
}

function session(me: Me, isNewUser: boolean): AuthSession {
  return {
    accessToken: `demo-access-${me.id}`,
    accessTokenExpiresAt: iso(Date.now() + 365 * 86_400_000),
    // Carries the phone so a restarted app (the demo server lives in memory) can sign back in.
    refreshToken: `demo-refresh|${me.phone}`,
    refreshTokenExpiresAt: iso(Date.now() + 365 * 86_400_000),
    user: me,
    isNewUser,
  };
}

function shopOf(id: string): MyShop {
  if (!state.shop || state.shop.id !== id) throw notFound();
  return state.shop;
}

type Body = Record<string, unknown> | undefined;

/** A signed-in buyer with sample orders and notifications (fresh demo data for this phone). */
function startUser(phone: string, language: 'en' | 'ta'): void {
  state = freshState();
  state.me = {
    id: uuidFor(`user:${phone}`),
    phone,
    name: null,
    language,
    roles: ['buyer'],
    isSeller: false,
    // The demo starts after the consent screen.
    consentRequired: false,
  };
  seedBuyer();
}

/** Answers one API call. Throws DemoError like the API would. */
/** Demo orders that no longer block account deletion. */
const DEMO_DONE: string[] = [
  'completed',
  'expired',
  'cancelled_by_buyer',
  'cancelled_by_seller',
  'refunded',
  'partially_refunded',
];

export async function demoRequest(method: Method, rawPath: string, body: Body): Promise<unknown> {
  // A little latency so loading states are visible, without slowing testers down.
  await new Promise((r) => setTimeout(r, 180 + Math.random() * 220));
  const [path, query = ''] = rawPath.split('?');
  const q = new URLSearchParams(query);
  const seg = path!.split('/').filter(Boolean);
  const is = (m: Method, pattern: string) => {
    if (m !== method) return false;
    const p = pattern.split('/').filter(Boolean);
    return p.length === seg.length && p.every((x, i) => x.startsWith(':') || x === seg[i]);
  };

  // ── Auth ──
  if (is('GET', '/auth/methods')) return { whatsapp: false }; // the demo signs in by SMS code
  if (is('POST', '/auth/session')) {
    const token = String(body?.firebaseIdToken ?? '');
    const [, phone, code] = token.split('|');
    if (!phone || code !== DEMO_OTP) {
      throw new DemoError(401, 'invalid_token', 'That code did not work.');
    }
    const fresh = !state.me || state.me.phone !== phone;
    if (fresh) startUser(phone, body?.language === 'ta' ? 'ta' : 'en');
    return session(state.me!, fresh);
  }
  if (is('POST', '/auth/refresh')) {
    const [kind, phone] = String(body?.refreshToken ?? '').split('|');
    if (!state.me && kind === 'demo-refresh' && phone) startUser(phone, 'en');
    return session(requireMe(), false);
  }
  if (is('POST', '/auth/logout')) return undefined;
  if (is('GET', '/me')) return requireMe();
  // Festival pre-orders (prompt 27): off in demo builds; lists are empty.
  if (is('GET', '/festivals') || is('GET', '/seller/preorder-windows')) return [];
  // Request a Custom (prompt 26): off in demo builds; lists are empty.
  if (is('GET', '/custom-requests') || is('GET', '/seller/custom-requests')) return [];
  if (is('GET', '/customisations') || is('GET', '/seller/customisations')) return [];
  // Order again and buyer preferences (prompt 24).
  if (is('GET', '/me/order-again')) return [];
  if (is('GET', '/me/preferences'))
    return { autoFollowMakers: state.autoFollow ?? true, weeklyDigest: false };
  if (is('PUT', '/me/preferences/auto-follow')) {
    state.autoFollow = !!body?.enabled;
    return { autoFollowMakers: state.autoFollow, weeklyDigest: false };
  }
  // Server flags (prompts 23–30): demo builds keep every new feature off.
  if (is('GET', '/flags') || is('GET', '/me/flags')) {
    // Custom orders need a real maker to answer, so the demo doesn't offer them.
    return {
      ...Object.fromEntries(FLAG_KEYS.map((k) => [k, flagDefault(k)])),
      custom_products: false,
    };
  }

  // ── Privacy (prompt 21): consents, legal info, export, deletion ──
  if (is('GET', '/legal/info')) return { entity: '', address: '', retentionYears: 8 };
  if (is('GET', '/me/consents')) {
    requireMe();
    return consentPurposeSchema.options.map((purpose) => {
      const granted = REQUIRED_CONSENTS.includes(purpose) || state.consents.has(purpose);
      return {
        purpose,
        granted,
        version: granted ? consentVersion(purpose) : null,
        decidedAt: granted ? new Date().toISOString() : null,
        needsAction: false,
      };
    });
  }
  if (is('POST', '/me/consents')) {
    requireMe();
    for (const d of (body?.decisions ?? []) as { purpose: string; granted: boolean }[]) {
      if (d.granted) state.consents.add(d.purpose);
      else state.consents.delete(d.purpose);
    }
    return demoRequest('GET', '/me/consents', undefined);
  }
  if (is('GET', '/me/export'))
    return { exportedAt: new Date().toISOString(), profile: requireMe() };
  if (is('GET', '/me/deletion')) {
    requireMe();
    const open = state.orders.filter((o) => !DEMO_DONE.includes(o.view.status)).length;
    return {
      blockers: open ? [{ kind: 'open_orders', count: open }] : [],
      coolingOffDays: DELETION_COOLING_OFF_DAYS,
    };
  }
  if (is('POST', '/me/deletion')) {
    requireMe();
    state = freshState();
    return { dueAt: new Date(Date.now() + DELETION_COOLING_OFF_DAYS * 86_400_000).toISOString() };
  }
  if (is('PATCH', '/me')) {
    const me = requireMe();
    if (typeof body?.name === 'string') me.name = body.name;
    if (body?.language === 'ta' || body?.language === 'en') me.language = body.language;
    return me;
  }

  // ── Trust: reviews, disputes, grievances, KYC (prompt 19) ──
  const trust = trustRequest(state.trust, {
    method,
    seg,
    query: q,
    body: body ?? undefined,
    is: (m, pattern) => is(m, pattern),
    err: (status, code, message) => new DemoError(status, code, message),
    newId,
    order: (id) =>
      state.orders.find((o) => o.view.id === id)?.view ??
      (state.sellerOrders.find((o) => o.id === id) as unknown as OrderView | undefined) ??
      null,
    allOrders: () => state.orders.map((o) => o.view),
    setOrderStatus: (id, status) => {
      for (const o of [
        ...state.orders.map((x) => x.view),
        ...(state.sellerOrders as unknown as OrderView[]),
      ]) {
        if (o.id !== id) continue;
        o.status = status;
        o.timeline.push({ status, at: iso(Date.now()) });
      }
    },
    imageUrl: (id) => uploadedImage(id)?.urls.full ?? null,
    myHandle: () => state.shop?.handle ?? null,
    myFirstName: () => state.me?.name?.split(' ')[0] ?? 'You',
    shopIsFood: () =>
      ['cakes', 'food'].some((slug) => categoryBySlug(slug).id === state.shop?.categoryId),
  });
  if (trust) return trust.value;

  // ── Catalogue and discovery ──
  if (is('GET', '/categories')) return DEMO_CATEGORIES.map(({ icon: _i, ...c }) => c);
  if (is('GET', '/home')) {
    const items = DEMO_PRODUCTS.map(feedItem);
    const pick = (test: (p: DemoProduct) => boolean) =>
      DEMO_PRODUCTS.filter(test)
        .slice(0, 10)
        .map((p) => items.find((i) => i.id === productId(p.key))!);
    const rows: [HomeSectionKey, FeedItem[]][] = [
      ['popular', pick((p) => !!p.trending || !!p.bestseller)],
      ['new', pick((p) => !!p.freshToday)],
      ['loved', pick((p) => p.rating >= 4.8)],
      ['budget', pick((p) => lowest(p) <= 29_900)],
    ];
    const home: HomePage = {
      origin: { lat: 10.805, lng: 78.6856, approximate: !q.get('lat') },
      categories: DEMO_CATEGORIES.flatMap((c) => {
        const own = DEMO_PRODUCTS.filter((p) => p.category === c.slug);
        return own[0]
          ? [{ slug: c.slug, liveProducts: own.length, photo: demoImage(own[0].photo) }]
          : [];
      }),
      sections: rows
        .filter(([, list]) => list.length >= 3)
        .map(([key, list]) => ({ key, items: list })),
    };
    return home;
  }
  if (is('GET', '/feed')) {
    const category = q.get('category');
    const products = DEMO_PRODUCTS.filter((p) => !category || p.category === category);
    const sellers = new Set(products.map((p) => p.maker));
    return {
      items: refineDemo(products.map(feedItem), q),
      nextCursor: null,
      origin: { lat: 10.805, lng: 78.6856, approximate: !q.get('lat') },
      makers: q.get('cursor')
        ? undefined
        : DEMO_MAKERS.filter((m) => sellers.has(m.handle))
            .map((m) => ({
              ...makerSummary(m),
              location: m.location,
              distanceKm: m.distanceKm,
              liveProducts: DEMO_PRODUCTS.filter((p) => p.maker === m.handle).length,
              cover: m.cover ? demoImage(m.cover) : null,
            }))
            .sort((a, b) => a.distanceKm - b.distanceKm),
    };
  }
  if (is('GET', '/search')) {
    const term = (q.get('q') ?? '').trim().toLowerCase();
    const category = q.get('category');
    const items = DEMO_PRODUCTS.filter((p) => {
      const m = makerByHandle(p.maker)!;
      if (category && p.category !== category) return false;
      return [p.title, p.titleTa, p.description, m.businessName, categoryBySlug(p.category).nameEn]
        .join(' ')
        .toLowerCase()
        .includes(term);
    }).map(feedItem);
    return { items: refineDemo(items, q), nextCursor: null, terms: term ? [term] : [] };
  }
  if (is('GET', '/products/:id')) {
    const p = productById(seg[1]!);
    if (!p) throw notFound();
    return publicProduct(p);
  }
  if (is('GET', '/shops/:handle')) {
    const m = makerByHandle(decodeURIComponent(seg[1]!));
    if (!m) throw notFound();
    return publicShop(m);
  }
  if (is('GET', '/shops/:handle/products')) {
    const handle = decodeURIComponent(seg[1]!);
    return {
      items: DEMO_PRODUCTS.filter((p) => p.maker === handle).map(productCard),
      nextCursor: null,
    };
  }

  // ── Saved and following ──
  if (is('GET', '/me/saved')) {
    return { productIds: [...state.saved], shopHandles: [...state.following] };
  }
  if (is('PUT', '/me/saved-products/:id')) return void state.saved.add(seg[2]!);
  if (is('DELETE', '/me/saved-products/:id')) return void state.saved.delete(seg[2]!);
  if (is('GET', '/me/saved-products')) {
    const items = [...state.saved]
      .map(productById)
      .filter((p): p is DemoProduct => !!p)
      .map(savedCard);
    return { items, nextCursor: null };
  }
  if (is('PUT', '/me/following/:handle'))
    return void state.following.add(decodeURIComponent(seg[2]!));
  if (is('DELETE', '/me/following/:handle'))
    return void state.following.delete(decodeURIComponent(seg[2]!));
  if (is('GET', '/me/following')) {
    const items = [...state.following]
      .map(makerByHandle)
      .filter((m): m is DemoMaker => !!m)
      .map(followedShop);
    return { items, nextCursor: null };
  }
  if (is('POST', '/reports')) return { id: newId('report'), alreadyReported: false };

  // ── Bag ──
  if (is('GET', '/cart')) return cartView();
  if (is('DELETE', '/cart')) {
    state.cart = { maker: null, lines: [] };
    return undefined;
  }
  if (is('PUT', '/cart/items/:variantId')) {
    const id = seg[2]!;
    const f = findVariant(id);
    if (!f) throw new DemoError(404, 'product_not_found', 'This product is not available.');
    const quantity = Number(body?.quantity ?? 0);
    if (quantity <= 0) {
      state.cart.lines = state.cart.lines.filter((l) => l.variantId !== id);
      if (state.cart.lines.length === 0) state.cart.maker = null;
      return cartView();
    }
    if (state.cart.maker && state.cart.maker !== f.product.maker && state.cart.lines.length > 0) {
      if (!body?.replaceCart) {
        const m = makerByHandle(state.cart.maker)!;
        throw new DemoError(409, 'cart_other_seller', 'Your bag has items from another maker.', {
          seller: {
            handle: m.handle,
            businessName: m.businessName,
            areaName: m.areaName,
            city: 'Trichy',
            acceptingOrders: true,
          },
        });
      }
      state.cart.lines = [];
    }
    state.cart.maker = f.product.maker;
    const line = state.cart.lines.find((l) => l.variantId === id);
    if (line) line.quantity = quantity;
    else state.cart.lines.push({ variantId: id, quantity });
    return cartView();
  }

  // ── Addresses ──
  if (is('GET', '/me/addresses')) return { items: state.addresses };
  if (is('POST', '/me/addresses')) {
    const a: Address = {
      id: newId('address'),
      name: String(body?.name ?? ''),
      phone: String(body?.phone ?? '').replace(/^(\d{10})$/, '+91$1'),
      line1: String(body?.line1 ?? ''),
      line2: (body?.line2 as string | undefined) ?? null,
      landmark: (body?.landmark as string | undefined) ?? null,
      city: String(body?.city ?? 'Trichy'),
      state: 'Tamil Nadu',
      pincode: String(body?.pincode ?? ''),
      isDefault: state.addresses.length === 0,
    };
    state.addresses.push(a);
    return a;
  }
  if (is('DELETE', '/me/addresses/:id')) {
    state.addresses = state.addresses.filter((a) => a.id !== seg[2]);
    return undefined;
  }

  // ── Orders ──
  if (is('POST', '/orders')) {
    const cart = cartView();
    if (!cart.seller) throw new DemoError(409, 'cart_empty', 'Your bag is empty.');
    const m = makerByHandle(cart.seller.handle)!;
    const mode = body?.fulfilmentMode === 'local_delivery' ? 'local_delivery' : 'pickup';
    const slot = cart.pickupSlots.find((s) => s.start === body?.pickupSlotStart) ?? null;
    if (mode === 'pickup' && !slot) {
      throw new DemoError(
        409,
        'pickup_slot_unavailable',
        'That pickup time is no longer available.',
      );
    }
    const address =
      mode === 'local_delivery'
        ? (state.addresses.find((a) => a.id === body?.addressId) ?? null)
        : null;
    const view = makeOrder({
      maker: m,
      items: cart.lines.map((l) => {
        const f = findVariant(l.variantId)!;
        return {
          id: newId('item'),
          productId: l.productId,
          variantId: l.variantId,
          title: l.title,
          titleTa: l.titleTa,
          variantLabel: l.variantLabel,
          unitPricePaise: l.unitPricePaise,
          quantity: l.quantity,
          lineTotalPaise: l.unitPricePaise * l.quantity,
          photo: demoImage(f.product.photo),
        };
      }),
      mode,
      address,
      slot,
      status: 'awaiting_payment',
      timeline: [{ status: 'awaiting_payment', at: iso(Date.now()) }],
      createdAt: Date.now(),
    });
    state.orders.unshift({ view, placedAt: null, paymentId: null, sellerUserView: false });
    state.cart = { maker: null, lines: [] };
    return view;
  }
  if (is('GET', '/orders')) {
    state.orders.forEach(advance);
    return { items: state.orders.map((o) => o.view) };
  }
  const order = (id: string) => {
    const o = state.orders.find((x) => x.view.id === id);
    if (!o) throw new DemoError(404, 'order_not_found', 'Order not found.');
    advance(o);
    return o;
  };
  if (is('GET', '/orders/:id')) return order(seg[1]!).view;
  if (is('POST', '/orders/:id/reorder')) {
    const o = order(seg[1]!);
    for (const [i, item] of o.view.items.entries()) {
      await demoRequest('PUT', `/cart/items/${item.variantId}`, {
        quantity: item.quantity,
        replaceCart: i === 0,
      });
    }
    return { cart: cartView(), changes: [] };
  }
  if (is('POST', '/orders/:id/cancel')) {
    const o = order(seg[1]!);
    if (!o.view.canCancel)
      throw new DemoError(409, 'invalid_order_status', 'This order can’t be changed now.');
    const paid = o.view.status === 'placed';
    o.view.status = 'cancelled_by_buyer';
    o.view.canCancel = false;
    o.view.expiresAt = null;
    o.view.respondBy = null;
    o.view.timeline.push({ status: 'cancelled_by_buyer', at: iso(Date.now()) });
    o.placedAt = null;
    if (paid && o.paymentId) {
      const pay = state.payments.get(o.paymentId)!;
      pay.status = 'refunded';
      pay.refundedPaise = pay.amountPaise;
      notify(
        'refund_processed_for_buyer',
        { code: o.view.code, amount: `₹${(pay.amountPaise / 100).toFixed(0)}` },
        o.view.id,
      );
    }
    return o.view;
  }
  if (is('POST', '/orders/:id/pay')) {
    const o = order(seg[1]!);
    const paymentId = newId('payment');
    o.paymentId = paymentId;
    state.payments.set(paymentId, {
      id: paymentId,
      orderId: o.view.id,
      status: 'pending',
      amountPaise: o.view.totalPaise,
      refundedPaise: 0,
    });
    const start: StartPayment = {
      paymentId,
      provider: 'razorpay',
      keyId: 'rzp_test_demo',
      providerOrderId: `order_demo_${paymentId.slice(0, 8)}`,
      amountPaise: o.view.totalPaise,
      currency: 'INR',
      orderCode: o.view.code,
    };
    return start;
  }
  if (is('GET', '/orders/:id/payment')) {
    const o = order(seg[1]!);
    return { payment: o.paymentId ? (state.payments.get(o.paymentId) ?? null) : null };
  }
  if (is('GET', '/payments/:id')) {
    const p = state.payments.get(seg[1]!);
    if (!p) throw notFound();
    return p;
  }

  // ── Chat ──
  if (is('GET', '/orders/:id/messages')) {
    const id = seg[1]!;
    const seller = state.sellerOrders.find((x) => x.id === id);
    const view = seller ?? order(id).view;
    return {
      items: state.chats.get(id) ?? [],
      open: true,
      me: seller ? 'seller' : 'buyer',
      code: view.code,
    };
  }
  if (is('POST', '/orders/:id/messages')) {
    const id = seg[1]!;
    const seller = state.sellerOrders.some((x) => x.id === id);
    const msg: ChatMessage = {
      id: newId('msg'),
      from: seller ? 'seller' : 'buyer',
      body: maskContacts(String(body?.body ?? '')),
      createdAt: iso(Date.now()),
    };
    const list = [...(state.chats.get(id) ?? []), msg];
    state.chats.set(id, list);
    // A friendly reply a moment later, so the chat feels alive in the demo.
    setTimeout(() => {
      const reply: ChatMessage = {
        id: newId('msg'),
        from: seller ? 'buyer' : 'seller',
        body: state.me?.language === 'ta' ? 'சரி, நன்றி! 🙏' : 'Sure, thank you! 🙏',
        createdAt: iso(Date.now()),
      };
      state.chats.set(id, [...(state.chats.get(id) ?? []), reply]);
    }, 4_000);
    return msg;
  }

  // ── Notifications ──
  if (is('GET', '/me/notifications')) {
    state.orders.forEach(advance);
    return {
      items: state.notifications,
      unread: state.notifications.filter((n) => !n.read).length,
    };
  }
  if (is('POST', '/me/notifications/read-all')) {
    state.notifications.forEach((n) => (n.read = true));
    return undefined;
  }
  if (is('POST', '/me/notifications/:id/read')) {
    const n = state.notifications.find((x) => x.id === seg[2]);
    if (n) n.read = true;
    return undefined;
  }
  if (is('PUT', '/me/push-token') || is('DELETE', '/me/push-token')) return undefined;

  // ── Maker: shop ──
  if (is('GET', '/sellers/me')) return { shop: state.shop };
  if (is('GET', '/sellers/handle-available')) {
    const h = q.get('handle') ?? '';
    return { available: !makerByHandle(h) && h.length >= 3 };
  }
  if (is('POST', '/sellers')) {
    const me = requireMe();
    state.shop = {
      id: newId('shop'),
      handle: String(body?.handle),
      businessName: String(body?.businessName),
      categoryId: String(body?.categoryId),
      storyEn: null,
      storyTa: null,
      areaName: 'Thillai Nagar',
      city: 'Trichy',
      pincode: '620018',
      location: { lat: 10.82, lng: 78.68 },
      pickupAddressLine: null,
      pickupLandmark: null,
      openingHours: DEMO_MAKERS[0]!.hours,
      pickupAvailable: true,
      localDelivery: false,
      localDeliveryFeePaise: 0,
      cover: null,
      status: 'active',
      verified: false,
      missingForSubmit: ['story', 'pickup_address'],
    };
    me.isSeller = true;
    me.roles = ['buyer', 'seller'];
    seedSellerOrders(state.shop);
    return state.shop;
  }
  if (is('PATCH', '/sellers/:id')) {
    const shop = shopOf(seg[1]!);
    const patch = { ...(body ?? {}) } as Partial<MyShop> & { coverMediaId?: string | null };
    const { coverMediaId, ...rest } = patch;
    Object.assign(shop, rest);
    if (coverMediaId !== undefined) shop.cover = coverMediaId ? uploadedImage(coverMediaId) : null;
    shop.missingForSubmit = [
      ...(!shop.storyEn && !shop.storyTa ? ['story'] : []),
      ...(!shop.pickupAddressLine ? ['pickup_address'] : []),
    ];
    return shop;
  }
  if (is('POST', '/sellers/:id/submit') || is('POST', '/sellers/:id/resume')) {
    const shop = shopOf(seg[1]!);
    shop.status = 'active';
    return shop;
  }
  if (is('POST', '/sellers/:id/pause')) {
    const shop = shopOf(seg[1]!);
    shop.status = 'paused';
    return shop;
  }

  // ── Maker: products ──
  if (is('GET', '/seller/products')) {
    const archived = q.get('archived') === 'true';
    return {
      items: state.products
        .filter((p) => (p.status === 'archived') === archived)
        .map(sellerProductCard),
    };
  }
  if (is('POST', '/seller/products')) {
    const p: SellerProduct = withProblems({
      id: String(body?.id ?? newId('product')),
      title: null,
      titleTa: null,
      description: null,
      descriptionTa: null,
      categoryId: state.shop?.categoryId ?? null,
      madeToOrder: false,
      leadTimeDays: null,
      fulfilmentModes: ['pickup'],
      status: 'draft',
      moderationStatus: 'live',
      variants: [
        {
          id: newId('variant'),
          label: null,
          labelTa: null,
          attributes: {},
          pricePaise: 0,
          stock: 1,
        },
      ],
      photos: [],
      publishProblems: [],
      updatedAt: iso(Date.now()),
    });
    state.products.unshift(p);
    return p;
  }
  const own = (id: string) => {
    const p = state.products.find((x) => x.id === id);
    if (!p) throw new DemoError(404, 'product_not_found', 'This product isn’t available.');
    return p;
  };
  if (is('GET', '/seller/products/:id')) return own(seg[2]!);
  if (is('PATCH', '/seller/products/:id')) {
    const p = own(seg[2]!);
    const patch = { ...(body ?? {}) } as Record<string, unknown>;
    const { variants, ...rest } = patch;
    Object.assign(p, rest);
    if (Array.isArray(variants)) {
      p.variants = (
        variants as {
          id?: string;
          label?: string | null;
          labelTa?: string | null;
          pricePaise: number;
          stock: number;
        }[]
      ).map((x) => ({
        id: x.id ?? newId('variant'),
        label: x.label ?? null,
        labelTa: x.labelTa ?? null,
        attributes: {},
        pricePaise: x.pricePaise,
        stock: x.stock,
      }));
    }
    Object.assign(p, withProblems(p));
    return p;
  }
  if (is('PUT', '/seller/products/:id/photos')) {
    const p = own(seg[2]!);
    const ids = (body?.mediaIds as string[] | undefined) ?? [];
    p.photos = ids.map(uploadedImage).filter((x): x is Image => !!x);
    Object.assign(p, withProblems(p));
    return p;
  }
  if (is('PUT', '/seller/products/:id/variants/:variantId/stock')) {
    const p = own(seg[2]!);
    const x = p.variants.find((vv) => vv.id === seg[4]);
    if (x) x.stock = Number(body?.stock ?? x.stock);
    return withProblems(p);
  }
  if (is('POST', '/seller/products/:id/:action')) {
    const p = own(seg[2]!);
    const action = seg[3];
    if (action === 'publish' || action === 'resume') {
      if (withProblems(p).publishProblems.length > 0) {
        throw new DemoError(422, 'product_incomplete', 'Fill in the missing details first.');
      }
      p.status = 'active';
    }
    if (action === 'pause') p.status = 'paused';
    if (action === 'archive') p.status = 'archived';
    if (action === 'restore') p.status = 'draft';
    return withProblems(p);
  }

  // ── Maker: orders ──
  if (is('GET', '/seller/earnings')) {
    const done = state.sellerOrders.filter((o) => o.status === 'completed');
    const gross = done.reduce((n, o) => n + o.totalPaise, 0);
    const tcs = Math.round(gross * 0.005);
    const tds = Math.round(gross * 0.001);
    return {
      waiting: {
        orders: done.length,
        grossPaise: gross,
        commissionPaise: 0,
        commissionGstPaise: 0,
        tcsPaise: tcs,
        tdsPaise: tds,
        netPaise: gross - tcs - tds,
      },
      underReviewOrders: 0,
      onTheWayPaise: 0,
      paidPaise: 0,
      payoutsPaused: false,
      payouts: [],
    };
  }
  if (is('GET', '/seller/orders')) {
    const f = q.get('filter') ?? 'new';
    const groups: Record<string, OrderStatus[]> = {
      new: ['placed'],
      active: ['accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery'],
      done: ['completed', 'cancelled_by_seller', 'cancelled_by_buyer', 'refunded'],
    };
    return { items: state.sellerOrders.filter((o) => groups[f]?.includes(o.status)) };
  }
  const sellerOrder = (id: string) => {
    const o = state.sellerOrders.find((x) => x.id === id);
    if (!o) throw new DemoError(404, 'order_not_found', 'Order not found.');
    return o;
  };
  if (is('GET', '/seller/orders/:id')) return sellerOrder(seg[2]!);
  if (is('POST', '/seller/orders/:id/:action')) {
    const o = sellerOrder(seg[2]!);
    const action = seg[3];
    const move = (to: OrderStatus) => {
      o.status = to;
      o.timeline.push({ status: to, at: iso(Date.now()) });
      o.respondBy = null;
      const next = sellerView(o as unknown as OrderView, '');
      o.actions = next.actions;
    };
    if (action === 'accept') {
      move('accepted');
      demoSellerCodes.set(o.id, String(100000 + Math.floor(Math.random() * 900000)));
    } else if (action === 'reject' || action === 'cancel') move('cancelled_by_seller');
    else if (action === 'preparing') move('preparing');
    else if (action === 'ready')
      move(o.fulfilmentMode === 'pickup' ? 'ready_for_pickup' : 'out_for_delivery');
    else if (action === 'complete') {
      const expected = demoSellerCodes.get(o.id);
      if (String(body?.code) !== expected && String(body?.code) !== DEMO_OTP) {
        throw new DemoError(400, 'pickup_code_wrong', 'That code doesn’t match.', {
          attemptsLeft: 4,
        });
      }
      move('completed');
    }
    return o;
  }

  // ── Media (demo: photos stay on the phone) ──
  if (is('POST', '/media/uploads')) {
    const mediaId = newId('media');
    return {
      mediaId,
      uploadUrl: 'https://demo.invalid/upload',
      method: 'PUT',
      headers: {},
      expiresAt: iso(Date.now() + 600_000),
    };
  }
  if (is('POST', '/media/:id/complete') || is('GET', '/media/:id')) {
    const id = seg[1]!;
    const asset: MediaAsset = {
      id,
      purpose: 'product_photo',
      status: 'ready',
      rejectReason: null,
      image: uploadedImage(id),
    };
    return asset;
  }

  throw new DemoError(404, 'not_found', `Not available in the demo: ${method} ${path}`);
}

/** For demo-only screens (earnings, payouts) that have no API yet. */
export function demoSnapshot() {
  return {
    shop: state.shop,
    sellerOrders: state.sellerOrders,
    orders: state.orders.map((o) => o.view),
    me: state.me,
  };
}

export { ok };
