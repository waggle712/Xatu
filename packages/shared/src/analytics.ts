import { mediaPurposeSchema } from './media.ts';
import { z } from 'zod';
import { reportReasonSchema } from './social.ts';

const id = z.string().uuid();
const fulfilmentMode = z.enum(['courier', 'pickup', 'local_delivery']);
const mediaPurpose = mediaPurposeSchema;
const shareTargetType = z.enum(['product', 'shop']);
/** What a report can be about (a review is reported as itself; the app sends its own kind). */
const reportTargetType = z.enum([
  'product',
  'shop',
  'review',
  'conversation',
  'reel',
  'reel_comment',
]);
const handle = z.string().max(30);

/**
 * Pilot analytics events (30-day pilot targets). Shared by the API and the app so both
 * send the same names and shapes. Properties are strict: no personal data (phone, name,
 * address) ever goes to analytics. The distinct id is always the Xatu user id (UUID).
 */
/** The seven games of the week, and the one with two products. */
const GAME = z.enum(['kolam', 'lamps', 'shells', 'dye', 'garland', 'weave', 'wheel', 'pick']);

export const analyticsEvents = {
  /** Order again tapped on Home or Orders (prompt 24). */
  reorder_tapped: z.strictObject({ order_id: id, source: z.enum(['home', 'orders']) }),
  /** A new-batch push was handed to the push provider. Fired by the API. */
  batch_push_sent: z.strictObject({ batch_id: id, seller_id: id }),
  /** A buyer opened the app from a new-batch push. */
  batch_push_opened: z.strictObject({ batch_id: id }),
  /** Request a Custom (prompt 26). Fired by the API. */
  custom_request_created: z.strictObject({
    request_id: id,
    has_voice: z.boolean(),
    has_photo: z.boolean(),
  }),
  custom_quote_sent: z.strictObject({
    request_id: id,
    seller_id: id,
    quote_count: z.number().int().positive(),
  }),
  custom_quote_accepted: z.strictObject({
    request_id: id,
    quote_count: z.number().int().positive(),
  }),
  custom_order_placed: z.strictObject({ request_id: id, order_id: id }),
  /** Order Together (prompt 29). Fired by the API. */
  group_order_created: z.strictObject({ group_id: id }),
  group_order_joined: z.strictObject({ group_id: id }),
  group_order_closed: z.strictObject({
    group_id: id,
    paid_members: z.number().int().nonnegative(),
    dropped: z.number().int().nonnegative(),
  }),
  /** Gift in Trichy (prompt 28). Fired by the API. */
  gift_order_placed: z.strictObject({ order_id: id, has_voice_note: z.boolean() }),
  gift_claimed: z.strictObject({ order_id: id }),
  gift_recipient_signed_up: z.strictObject({ order_id: id }),
  /** Festival pre-orders (prompt 27). Fired by the API. */
  preorder_window_opened: z.strictObject({
    window_id: id,
    campaign: z.string().max(60),
    slot_cap: z.number().int().positive(),
  }),
  preorder_placed: z.strictObject({ window_id: id, order_id: id, campaign: z.string().max(60) }),
  /** Fresh Today rail shown on Home (prompt 23). */
  fresh_rail_viewed: z.strictObject({ batch_count: z.number().int().nonnegative() }),
  /** A maker posted a batch. Fired by the API. */
  batch_posted: z.strictObject({
    batch_id: id,
    seller_id: id,
    quantity: z.number().int().positive(),
  }),
  /** A batch sold out. Fired by the API. */
  batch_sold_out: z.strictObject({
    batch_id: id,
    seller_id: id,
    minutes_to_sell_out: z.number().int().nonnegative(),
  }),
  /**
   * A login code went out on WhatsApp. Fired by the API; the distinct id is the challenge id
   * (there is no user yet), never the phone.
   */
  otp_sent: z.strictObject({ channel: z.literal('whatsapp'), language: z.enum(['ta', 'en']) }),
  /** The app sent the code by SMS instead of WhatsApp (the person chose it, or WhatsApp failed). */
  otp_sms_fallback: z.strictObject({ reason: z.enum(['user_choice', 'whatsapp_unavailable']) }),
  /**
   * A new account was created. Fired by the API on first sign-in; `method` is how the phone was
   * proved (a WhatsApp code, or Firebase SMS).
   */
  buyer_signed_up: z.strictObject({
    language: z.enum(['ta', 'en']),
    method: z.enum(['whatsapp', 'sms']),
  }),
  /** A seller profile was created. */
  seller_signed_up: z.strictObject({
    seller_id: id,
    category_slug: z.string().optional(),
    city: z.string(),
  }),
  /** A product went live. */
  product_listed: z.strictObject({
    product_id: id,
    seller_id: id,
    category_slug: z.string().optional(),
    price_paise: z.number().int().nonnegative(),
  }),
  /** Payment verified by the server (webhook or Razorpay fetch), never from the app. */
  order_paid: z.strictObject({
    order_id: id,
    seller_id: id,
    total_paise: z.number().int().positive(),
    fulfilment_mode: fulfilmentMode,
  }),
  /** The order reached `completed` (picked up or delivered). */
  order_delivered: z.strictObject({ order_id: id, seller_id: id, fulfilment_mode: fulfilmentMode }),
  /** A buyer opened a product page. */
  product_viewed: z.strictObject({ product_id: id, shop_handle: z.string().max(30) }),
  /** The product panel opened over a reel or a photo with product dots. */
  quick_view_opened: z.strictObject({ product_id: id, source: z.enum(['reel', 'collection']) }),
  /** Someone commented on a reel. The words themselves are never sent. */
  reel_commented: z.strictObject({ reel_id: id }),
  /** A seller started a new listing (the draft was created). */
  product_draft_started: z.strictObject({ product_id: id, seller_id: id }),
  /** A buyer searched. The words themselves are never sent (they can contain names). */
  search_performed: z.strictObject({
    query_length: z.number().int().min(1).max(60),
    results: z.number().int().nonnegative(),
    transliterated: z.boolean(),
  }),
  /** A buyer opened a product from the feed or search. */
  feed_item_opened: z.strictObject({
    product_id: id,
    position: z.number().int().nonnegative(),
    source: z.enum(['feed', 'search']),
  }),
  /** A seller picked or took a photo and the upload began. */
  media_upload_started: z.strictObject({
    purpose: mediaPurpose,
    source: z.enum(['library', 'camera', 'recorder']),
    retry: z.boolean(),
  }),
  /** The worker finished the photo and it is ready to show. */
  media_upload_succeeded: z.strictObject({
    purpose: mediaPurpose,
    media_id: id,
    byte_size: z.number().int().positive(),
    duration_ms: z.number().int().nonnegative(),
  }),
  /** The upload or processing failed. `reject_reason` is the worker's code, e.g. `too_small`. */
  media_upload_failed: z.strictObject({
    purpose: mediaPurpose,
    reason: z.enum(['permission', 'network', 'rejected', 'timeout', 'unknown']),
    reject_reason: z.string().max(40).optional(),
  }),
  /** A buyer added an item to the bag (or changed its quantity). */
  cart_item_added: z.strictObject({ product_id: id, quantity: z.number().int().min(1).max(20) }),
  /** The order was created and its stock held (awaiting payment). Fired by the API. */
  order_created: z.strictObject({
    order_id: id,
    seller_id: id,
    total_paise: z.number().int().nonnegative(),
    fulfilment_mode: fulfilmentMode,
    item_count: z.number().int().positive(),
  }),
  /** The order couldn't be created; only the reason code. Fired by the app. */
  order_failed: z.strictObject({
    reason: z.enum([
      'out_of_stock',
      'price_changed',
      'cart_has_problems',
      'shop_not_accepting',
      'pickup_slot_unavailable',
      'network',
      'other',
    ]),
  }),
  /** The buyer tapped Pay and Razorpay Checkout opened. Fired by the app (never means paid). */
  payment_started: z.strictObject({ order_id: id }),
  /** An order was cancelled (buyer; maker rejected; or no reply in time = system). Fired by the API. */
  order_cancelled: z.strictObject({
    order_id: id,
    by: z.enum(['buyer', 'seller', 'system']),
    paid: z.boolean().optional(),
  }),
  /** The maker accepted a paid order. Fired by the API. */
  order_accepted: z.strictObject({
    order_id: id,
    seller_id: id,
    minutes_to_respond: z.number().int().min(0),
  }),
  /** The maker rejected a paid order (refunded automatically). Fired by the API. */
  order_rejected: z.strictObject({
    order_id: id,
    seller_id: id,
    reason: z.enum(['out_of_stock', 'cannot_make_in_time', 'shop_closed', 'other']),
  }),
  /** A chat message about an order (never its text). Fired by the API. */
  chat_message_sent: z.strictObject({
    order_id: id,
    from: z.enum(['buyer', 'seller']),
    masked: z.boolean(),
  }),
  /** A buyer saved a product (heart). */
  product_saved: z.strictObject({
    product_id: id,
    source: z.enum(['feed', 'search', 'product', 'saved']),
  }),
  product_unsaved: z.strictObject({ product_id: id }),
  shop_followed: z.strictObject({ shop_handle: handle }),
  shop_unfollowed: z.strictObject({ shop_handle: handle }),
  /** The share sheet was opened for a product or shop link. */
  share_tapped: z.strictObject({ target_type: shareTargetType }),
  /** "Browse as guest" was chosen on the welcome page. */
  guest_started: z.strictObject({}),
  /** A guest used something that needs an account. Only what kind of thing, never which one. */
  sign_in_asked: z.strictObject({
    reason: z.enum([
      'ask',
      'save',
      'follow',
      'like',
      'comment',
      'report',
      'shop',
      'buy',
      'custom',
      'grievance',
    ]),
  }),
  /** "There is a new version" was shown on an older build, and what the person did. */
  app_update: z.strictObject({
    action: z.enum(['shown', 'opened_store', 'later']),
    build: z.number().int().nonnegative(),
    latest_build: z.number().int().positive(),
  }),
  /** The page of a festival was opened: from its card on Home, or from the list of festivals. */
  festival_opened: z.strictObject({
    festival: z.string().regex(/^[a-z_]{2,30}$/),
    source: z.enum(['home', 'list']),
  }),
  /** A small game was opened, and played to its end. */
  play_started: z.strictObject({ game: GAME }),
  play_finished: z.strictObject({ game: GAME }),
  /** The app was opened from a shared link. */
  share_link_opened: z.strictObject({ target_type: shareTargetType, signed_in: z.boolean() }),
  /** A report was sent. Only the reason; the details text never goes to analytics. */
  report_submitted: z.strictObject({
    target_type: reportTargetType,
    reason: reportReasonSchema,
  }),
} as const;

export type AnalyticsEventName = keyof typeof analyticsEvents;
export type AnalyticsEventProps<E extends AnalyticsEventName> = z.infer<
  (typeof analyticsEvents)[E]
>;

/** Validates properties for an event; throws if they don't match. */
export function parseAnalyticsEvent<E extends AnalyticsEventName>(
  event: E,
  props: AnalyticsEventProps<E>,
): AnalyticsEventProps<E> {
  return analyticsEvents[event].parse(props) as AnalyticsEventProps<E>;
}

/**
 * PostHog feature flags. Every new feature ships behind one. Off unless PostHog says
 * otherwise, so the app behaves safely when PostHog is unreachable or not configured.
 */
/**
 * `default` is what an app without PostHog (or before it answers) does. The features of the first
 * release are on: a store build needs no analytics key to show them. Ordering and paying stay
 * off here; the server opens them with its `online_orders` flag, without a new app build.
 */
export const FEATURE_FLAGS = {
  checkout: {
    key: 'checkout',
    default: false,
    description: 'Bag, checkout, orders (and payment from prompt 15). Needs `catalog` on too.',
  },
  seller_onboarding: {
    key: 'seller-onboarding',
    default: true,
    description: 'Open your shop flow',
  },
  discovery: {
    key: 'discovery',
    default: true,
    description: 'Home feed, search and map. Needs `catalog` on too (cards open product pages).',
  },
  social: {
    key: 'social',
    default: true,
    description:
      'Save (heart), follow a maker, share links and report. Needs `catalog` on too (product pages).',
  },
  fulfilment: {
    key: 'fulfilment',
    default: false,
    description:
      "Maker's order list and actions, order chat, notifications inbox and push. Needs `checkout` on too.",
  },
  guest_browsing: {
    key: 'guest-browsing',
    default: true,
    description:
      '"Browse as guest" on the welcome page. Shared links open without an account either way.',
  },
  home_animation: {
    key: 'home-animation',
    default: false,
    description:
      'The stork film (it says 20% off) once people can order. Turn on only when the bag really takes 20% off. Before ordering opens the film always shows, with a line saying when the offer starts.',
  },
  catalog: {
    key: 'catalog',
    default: true,
    description: 'Seller product listing, product pages and shop product grids',
  },
} as const;

export type FeatureFlag = keyof typeof FEATURE_FLAGS;
