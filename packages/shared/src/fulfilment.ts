import { z } from 'zod';
import type { OpeningHours, Weekday } from './seller.ts';
import { APP_NAME } from '@xatu/config/brand';

// ───────────────────────────── Time in India ─────────────────────────────

const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const IST_WEEKDAY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
});
const IST_HOUR = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** YYYY-MM-DD in India. */
const istYmd = (d: Date) => IST_DAY.format(d);
const atIst = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00+05:30`);
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekdayOf = (ymd: string) =>
  IST_WEEKDAY.format(atIst(ymd, '12:00')).toLowerCase().slice(0, 3) as Weekday;

// ───────────────────────────── Pickup slots ─────────────────────────────

/** Slots on this many days the shop is open... */
export const PICKUP_SLOT_DAYS = 3;
/** ...looking at most this far ahead (a shop open one day a week still gets slots). */
export const PICKUP_LOOKAHEAD_DAYS = 14;
export const PICKUP_MIN_NOTICE_MS = 2 * 60 * 60_000;

export interface PickupSlot {
  start: Date;
  end: Date;
}

/**
 * One-hour pickup slots inside the shop's opening hours (IST), on the first 3 days with any
 * slot, from today (or after a made-to-order lead time) and at most 14 days ahead, each at least
 * 2 hours from now. The server recomputes these and accepts only one of them.
 */
export function pickupSlots(input: {
  hours: OpeningHours;
  now: Date;
  leadTimeDays: number;
}): PickupSlot[] {
  const first = addDays(istYmd(input.now), Math.max(0, input.leadTimeDays));
  const earliest = input.now.getTime() + PICKUP_MIN_NOTICE_MS;
  const slots: PickupSlot[] = [];
  let openDays = 0;
  for (let d = 0; d < PICKUP_LOOKAHEAD_DAYS && openDays < PICKUP_SLOT_DAYS; d++) {
    const ymd = addDays(first, d);
    const before = slots.length;
    for (const range of input.hours[weekdayOf(ymd)] ?? []) {
      const [oh, om] = range.open.split(':').map(Number) as [number, number];
      const [ch, cm] = range.close.split(':').map(Number) as [number, number];
      for (let h = om > 0 ? oh + 1 : oh; h * 60 + 60 <= ch * 60 + cm; h++) {
        const start = atIst(ymd, `${String(h).padStart(2, '0')}:00`);
        if (start.getTime() >= earliest)
          slots.push({ start, end: new Date(start.getTime() + 60 * 60_000) });
      }
    }
    if (slots.length > before) openDays += 1;
  }
  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}

// ───────────────────────────── Seller reply deadline ─────────────────────────────

/**
 * "End of day" (decided 12 Nov 2026): the maker must accept or reject by 21:00 IST the day the
 * order is placed; orders placed from 18:00 get until 21:00 the next day. Then it's cancelled
 * and refunded automatically.
 */
export const RESPOND_BY_HOUR = 21;
export const RESPOND_NEXT_DAY_FROM_HOUR = 18;

export function respondBy(placedAt: Date): Date {
  const ymd = istYmd(placedAt);
  const hour = Number(IST_HOUR.format(placedAt));
  const day = hour >= RESPOND_NEXT_DAY_FROM_HOUR ? addDays(ymd, 1) : ymd;
  return atIst(day, `${RESPOND_BY_HOUR}:00`);
}

// ───────────────────────────── Chat masking ─────────────────────────────

const MASK = '•••';

const OWN_DOMAIN = 'varorapp.com';
const TRAILING_PUNCT = /[.,;:!?)\]'"]+$/;

function isOwnHost(host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, '');
  return h === OWN_DOMAIN || h.endsWith(`.${OWN_DOMAIN}`);
}

/** Replaces a link with the mask unless it points at the app's own domain; keeps trailing punctuation. */
function maskLink(match: string): string {
  const trail = TRAILING_PUNCT.exec(match)?.[0] ?? '';
  const link = trail ? match.slice(0, -trail.length) : match;
  const host = link.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] ?? '';
  // Keep it only if the whole token is one clean own-domain URL: URL-safe characters, and no
  // second scheme or host-like token hiding in the path, query or fragment.
  const rest = link.slice(link.indexOf(host) + host.length);
  const clean =
    /^(?:https?:\/\/)?[a-z0-9.-]+(?::\d+)?(?:[/?#][A-Za-z0-9\-._~/%?#=&+:@]*)?$/i.test(link) &&
    !/https?:|[a-z0-9-]+\.[a-z]{2,}/i.test(rest);
  return isOwnHost(host) && clean ? match : `${MASK}${trail}`;
}

const PAYMENT_HOSTS =
  'rzp\\.io|paytm\\.me|paytm\\.com|razorpay\\.com|phon\\.pe|phonepe\\.com|pay\\.google\\.com|gpay\\.app|bit\\.ly|tinyurl\\.com|imjo\\.in|instamojo\\.com|cashfree\\.com|payu\\.in|pytm\\.me';

/**
 * Hides contact details and off-app payment routes in order and shop chat (so buyers and makers
 * keep the deal on Xatu): phone numbers in any common shape, UPI ids and links, emails, WhatsApp
 * links and every web link except the app's own domain. Prices, pincodes, order codes, quantities
 * and times are left alone. The server stores only the masked text.
 */
export function maskContacts(text: string): string {
  return (
    text
      .replace(/upi:\/\/\S*/gi, MASK)
      .replace(/https?:\/\/\S+/gi, maskLink)
      .replace(/wa\.me\/\+?\d+/gi, `wa.me/${MASK}`)
      // bare payment hosts, www. links, and generic host.tld/path forms
      .replace(
        new RegExp(
          `(?<![\\w@.-])(?:(?:${PAYMENT_HOSTS})(?:/\\S*)?|www\\.[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\S*|(?:[a-z0-9-]+\\.)+[a-z]{2,6}/[^\\s/]\\S*)`,
          'gi',
        ),
        maskLink,
      )
      .replace(/[\w.+-]+@[\w.-]+/g, MASK) // UPI ids and emails
      // groups of 3+ digits split by several spaces or tabs (same line only)
      .replace(
        /(?<![\d௦-௯])(?:\+?91[ \t]+)?[\d௦-௯]{3,}(?:[ \t]{2,}[\d௦-௯]{3,})+(?![\d௦-௯])/g,
        (m) => ((m.match(/[\d௦-௯]/g) ?? []).length >= 10 ? MASK : m),
      )
      .replace(
        /(?:\+?91[ \t.-]?|(?<![\d௦-௯])0)?(?<![\d௦-௯])[\d௦-௯](?:[ \t.-]?[\d௦-௯]){9,}(?![\d௦-௯])/g,
        MASK,
      ) // incl. Tamil digits
      .replace(/(?<![\w])\d{3,}[A-Za-z]{1,4}\d{3,}(?:[A-Za-z]{1,4}\d{2,})*(?![\w])/g, (m) =>
        (m.match(/\d/g) ?? []).length >= 9 ? MASK : m,
      )
  ); // digit runs broken by a few letters
}

export const MAX_CHAT_MESSAGE = 1_000;
/** Chat stays open this long after an order is completed or cancelled. */
export const CHAT_OPEN_DAYS_AFTER_END = 7;

export const sendMessageSchema = z.strictObject({
  body: z.string().trim().min(1).max(MAX_CHAT_MESSAGE),
});

export const chatMessageSchema = z.object({
  id: z.string().uuid(),
  from: z.enum(['buyer', 'seller']),
  body: z.string(),
  /** The sender deleted their account: body is empty and the app shows a placeholder. */
  removed: z.boolean().optional(),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

// ───────────────────────────── Notifications ─────────────────────────────

type Template = { title: string; body: string };

/**
 * Push / SMS / in-app texts. Never a pickup code or personal data (they show on lock screens).
 * Placeholders: {name}.
 */
export const NOTIFICATION_TEMPLATES = {
  order_new_for_seller: {
    en: { title: 'New order {code}', body: '{total} — please accept or reject it by {time}.' },
    ta: {
      title: 'புதிய ஆர்டர் {code}',
      body: '{total} — {time}க்குள் ஏற்கவும் அல்லது நிராகரிக்கவும்.',
    },
  },
  order_reminder_for_seller: {
    en: {
      title: 'Order {code} is waiting',
      body: 'Accept or reject it by {time}, or it will be cancelled.',
    },
    ta: {
      title: 'ஆர்டர் {code} காத்திருக்கிறது',
      body: '{time}க்குள் ஏற்கவும் அல்லது நிராகரிக்கவும், இல்லையெனில் ரத்தாகும்.',
    },
  },
  order_accepted_for_buyer: {
    en: {
      title: '{shop} accepted your order',
      body: 'Order {code} is confirmed. Open it to see the pickup details.',
    },
    ta: {
      title: '{shop} உங்கள் ஆர்டரை ஏற்றார்',
      body: 'ஆர்டர் {code} உறுதியானது. விவரங்களைப் பார்க்கத் திறக்கவும்.',
    },
  },
  order_ready_for_buyer: {
    en: { title: 'Order {code} is ready', body: '{shop} has it ready for you.' },
    ta: { title: 'ஆர்டர் {code} தயார்', body: '{shop} உங்களுக்காகத் தயாராக வைத்துள்ளார்.' },
  },
  order_out_for_delivery_for_buyer: {
    en: { title: 'Order {code} is on its way', body: '{shop} is bringing it to you.' },
    ta: { title: 'ஆர்டர் {code} வந்துகொண்டிருக்கிறது', body: '{shop} உங்களிடம் கொண்டு வருகிறார்.' },
  },
  order_rejected_for_buyer: {
    en: {
      title: 'Order {code} was cancelled',
      body: "The maker couldn't take it. Your money will be refunded.",
    },
    ta: {
      title: 'ஆர்டர் {code} ரத்து செய்யப்பட்டது',
      body: 'தயாரிப்பாளரால் ஏற்க முடியவில்லை. உங்கள் பணம் திருப்பித் தரப்படும்.',
    },
  },
  order_cancelled_by_seller_for_buyer: {
    en: {
      title: 'Order {code} was cancelled',
      body: "{shop} can't complete it after all. Your money will be refunded in full.",
    },
    ta: {
      title: 'ஆர்டர் {code} ரத்து செய்யப்பட்டது',
      body: '{shop} இதை முடிக்க முடியவில்லை. உங்கள் முழுப் பணமும் திருப்பித் தரப்படும்.',
    },
  },
  order_auto_cancelled_for_seller: {
    en: {
      title: 'Order {code} was cancelled',
      body: "It wasn't accepted in time, so the buyer is being refunded.",
    },
    ta: {
      title: 'ஆர்டர் {code} ரத்தானது',
      body: 'நேரத்தில் ஏற்கப்படாததால், வாங்குபவருக்குப் பணம் திருப்பித் தரப்படுகிறது.',
    },
  },
  order_cancelled_by_buyer_for_seller: {
    en: {
      title: 'Order {code} was cancelled',
      body: 'The buyer cancelled it before you accepted.',
    },
    ta: {
      title: 'ஆர்டர் {code} ரத்தானது',
      body: 'நீங்கள் ஏற்பதற்கு முன் வாங்குபவர் ரத்து செய்தார்.',
    },
  },
  order_completed_for_seller: {
    // No amount: the payout is net of TCS / TDS (and commission later), shown in payouts.
    en: {
      title: 'Order {code} completed',
      body: 'It will be in a payout after the 48-hour window.',
    },
    ta: {
      title: 'ஆர்டர் {code} முடிந்தது',
      body: '48 மணி நேர காலத்திற்குப் பிறகு இது பணப்பட்டுவாடாவில் சேரும்.',
    },
  },
  refund_processed_for_buyer: {
    en: { title: 'Refund sent', body: '{amount} for order {code} is on its way back to you.' },
    ta: {
      title: 'பணம் திருப்பி அனுப்பப்பட்டது',
      body: 'ஆர்டர் {code}க்கான {amount} உங்களுக்குத் திரும்ப வருகிறது.',
    },
  },
  dispute_opened_for_seller: {
    en: {
      title: 'A problem was reported on order {code}',
      body: 'Please respond by {time}. After that, our team decides without your side.',
    },
    ta: {
      title: 'ஆர்டர் {code}-இல் ஒரு புகார்',
      body: '{time}-க்குள் பதிலளிக்கவும். அதன் பிறகு உங்கள் பதில் இல்லாமல் எங்கள் குழு முடிவெடுக்கும்.',
    },
  },
  dispute_refund_for_buyer: {
    en: {
      title: 'Your complaint on order {code} was decided',
      body: '{amount} will be refunded to you.',
    },
    ta: {
      title: 'ஆர்டர் {code} புகாரில் முடிவு',
      body: '{amount} உங்களுக்குத் திருப்பித் தரப்படும்.',
    },
  },
  dispute_no_refund_for_buyer: {
    en: {
      title: 'Your complaint on order {code} was decided',
      body: 'Our team did not approve a refund. Open the order to see why.',
    },
    ta: {
      title: 'ஆர்டர் {code} புகாரில் முடிவு',
      body: 'எங்கள் குழு பணத்தைத் திருப்பித் தர ஒப்புதல் அளிக்கவில்லை. காரணத்தைப் பார்க்க ஆர்டரைத் திறக்கவும்.',
    },
  },
  dispute_decided_for_seller: {
    en: {
      title: 'The complaint on order {code} was decided',
      body: 'Open the order to see the decision.',
    },
    ta: { title: 'ஆர்டர் {code} புகாரில் முடிவு', body: 'முடிவைப் பார்க்க ஆர்டரைத் திறக்கவும்.' },
  },
  // Marketing (prompts 24–25): only with marketing_push consent, capped, never in quiet hours.
  batch_ready_for_follower: {
    en: { title: "{shop}'s {item} are ready", body: '{count} made today. Tap to order.' },
    ta: {
      title: '{shop} — {item} தயார்',
      body: 'இன்று {count} செய்யப்பட்டது. ஆர்டர் செய்யத் தட்டுங்கள்.',
    },
  },
  wishlist_back_in_stock: {
    en: { title: '{item} is back', body: 'Something you saved from {shop} is in stock again.' },
    ta: {
      title: '{item} மீண்டும் வந்துவிட்டது',
      body: '{shop} கடையில் நீங்கள் சேமித்தது மீண்டும் கிடைக்கிறது.',
    },
  },
  wishlist_price_drop: {
    en: {
      title: '{item} is now {price}',
      body: 'A price drop on something you saved from {shop}.',
    },
    ta: {
      title: '{item} இப்போது {price}',
      body: '{shop} கடையில் நீங்கள் சேமித்ததன் விலை குறைந்தது.',
    },
  },
  wishlist_preorder_open: {
    en: { title: 'Pre-orders open: {item}', body: '{shop} is taking pre-orders for {festival}.' },
    ta: {
      title: 'முன்பதிவு திறந்தது: {item}',
      body: '{festival}க்கு {shop} முன்பதிவு எடுக்கிறது.',
    },
  },
  weekly_digest: {
    en: {
      title: 'New near you this week',
      body: '{count} new things from makers near you. Take a look.',
    },
    ta: {
      title: 'இந்த வாரம் உங்கள் அருகே புதிது',
      body: 'அருகிலுள்ள தயாரிப்பாளர்களிடமிருந்து {count} புதியவை. பாருங்கள்.',
    },
  },
  // Seller nudges (prompt 25): about their own shop; quiet hours apply, no marketing consent needed.
  seller_daily_summary_for_seller: {
    en: { title: 'Today: {count} orders, {total}', body: 'Open your shop to see them.' },
    ta: { title: 'இன்று: {count} ஆர்டர்கள், {total}', body: 'பார்க்க உங்கள் கடையைத் திறக்கவும்.' },
  },
  seller_low_stock_for_seller: {
    en: { title: 'Only {count} left: {item}', body: 'Add stock so buyers can keep ordering.' },
    ta: {
      title: '{count} மட்டுமே மீதம்: {item}',
      body: 'வாங்குபவர்கள் தொடர்ந்து ஆர்டர் செய்ய இருப்பைச் சேர்க்கவும்.',
    },
  },
  seller_batch_reminder_for_seller: {
    en: { title: "Post today's batch?", body: 'Buyers nearby look for fresh batches around now.' },
    ta: {
      title: 'இன்றைய தயாரிப்பைப் பதிவிடலாமா?',
      body: 'அருகிலுள்ளவர்கள் இந்த நேரத்தில் புதியதைத் தேடுகிறார்கள்.',
    },
  },
  // Order Together (prompt 29).
  group_closed_for_seller: {
    en: { title: 'Group order: {count} orders', body: '{title} · {total}. Accept by {time}.' },
    ta: {
      title: 'குழு ஆர்டர்: {count} ஆர்டர்கள்',
      body: '{title} · {total}. {time}க்குள் ஏற்கவும்.',
    },
  },
  group_closed_for_member: {
    en: { title: 'Your group order is in', body: 'Sent to {shop}. Pick up {slot}.' },
    ta: {
      title: 'உங்கள் குழு ஆர்டர் அனுப்பப்பட்டது',
      body: '{shop} கடைக்கு அனுப்பப்பட்டது. {slot} வாங்கிக்கொள்ளுங்கள்.',
    },
  },
  group_cancelled_for_member: {
    en: {
      title: 'Group order cancelled',
      body: 'It was cancelled before it closed. Your payment is being refunded in full.',
    },
    ta: {
      title: 'குழு ஆர்டர் ரத்து',
      body: 'மூடுவதற்கு முன் ரத்து செய்யப்பட்டது. உங்கள் தொகை முழுமையாகத் திருப்பித் தரப்படும்.',
    },
  },
  // Gift in Trichy (prompt 28).
  gift_claimed_for_buyer: {
    en: { title: '{name} chose a delivery time', body: 'Your gift from {shop} arrives {slot}.' },
    ta: {
      title: '{name} டெலிவரி நேரத்தைத் தேர்ந்தெடுத்தார்',
      body: '{shop} கடையிலிருந்து உங்கள் பரிசு {slot} வரும்.',
    },
  },
  gift_claimed_for_seller: {
    en: {
      title: 'Gift {code}: address is in',
      body: 'Deliver {slot}. You can start making it now.',
    },
    ta: {
      title: 'பரிசு {code}: முகவரி வந்துவிட்டது',
      body: '{slot} டெலிவரி செய்யுங்கள். இப்போது செய்யத் தொடங்கலாம்.',
    },
  },
  gift_unclaimed_for_buyer: {
    en: {
      title: '{name} did not choose a time',
      body: 'We cancelled the gift and are refunding you in full.',
    },
    ta: {
      title: '{name} நேரத்தைத் தேர்ந்தெடுக்கவில்லை',
      body: 'பரிசை ரத்து செய்தோம். முழுத் தொகையும் திருப்பித் தரப்படும்.',
    },
  },
  // Festival pre-orders (prompt 27).
  preorder_reminder: {
    en: {
      title: '{festival} pre-order on {date}',
      body: '{item} from {shop}: pick it up on {date}.',
    },
    ta: {
      title: '{festival} முன்பதிவு: {date}',
      body: '{shop} கடையின் {item}: {date} அன்று வாங்கிக்கொள்ளுங்கள்.',
    },
  },
  preorder_reminder_for_seller: {
    en: {
      title: '{festival} pre-orders on {date}',
      body: '{count} to hand over on {date}. Plan your making.',
    },
    ta: {
      title: '{festival} முன்பதிவுகள்: {date}',
      body: '{date} அன்று {count} கொடுக்க வேண்டும். திட்டமிடுங்கள்.',
    },
  },
  // Request a Custom (prompt 26).
  custom_request_for_seller: {
    en: {
      title: 'Someone nearby wants {category} made',
      body: 'Budget {budget}. Send a quote within 48 hours.',
    },
    ta: {
      title: 'அருகில் ஒருவர் {category} செய்து கேட்கிறார்',
      body: 'பட்ஜெட் {budget}. 48 மணி நேரத்துக்குள் விலை அனுப்புங்கள்.',
    },
  },
  custom_quote_for_buyer: {
    en: { title: '{shop} sent a quote: {price}', body: 'Open your request to compare and choose.' },
    ta: {
      title: '{shop} விலை அனுப்பினார்: {price}',
      body: 'ஒப்பிட்டுத் தேர்ந்தெடுக்க உங்கள் கோரிக்கையைத் திறக்கவும்.',
    },
  },
  custom_quote_accepted_for_seller: {
    en: {
      title: 'Your quote was chosen: {price}',
      body: 'The order comes to you once the buyer pays.',
    },
    ta: {
      title: 'உங்கள் விலை தேர்ந்தெடுக்கப்பட்டது: {price}',
      body: 'வாங்குபவர் பணம் செலுத்தியதும் ஆர்டர் உங்களுக்கு வரும்.',
    },
  },
  // Customise this product: the maker approves first, then the buyer pays.
  customise_request_for_seller: {
    en: {
      title: 'New custom order request: {item}',
      body: 'Check the details and send your price within 48 hours.',
    },
    ta: {
      title: 'புதிய கஸ்டம் ஆர்டர் கோரிக்கை: {item}',
      body: 'விவரங்களைப் பார்த்து 48 மணி நேரத்துக்குள் விலையை அனுப்புங்கள்.',
    },
  },
  customise_answer_for_seller: {
    en: { title: 'The buyer replied about {item}', body: 'Read it, then send your price.' },
    ta: {
      title: '{item} பற்றி வாங்குபவர் பதிலளித்தார்',
      body: 'படித்துவிட்டு உங்கள் விலையை அனுப்புங்கள்.',
    },
  },
  customise_cancelled_for_seller: {
    en: {
      title: 'Custom request cancelled: {item}',
      body: 'The buyer cancelled it. Nothing to do.',
    },
    ta: {
      title: 'கஸ்டம் கோரிக்கை ரத்து: {item}',
      body: 'வாங்குபவர் ரத்து செய்தார். நீங்கள் எதுவும் செய்ய வேண்டாம்.',
    },
  },
  customise_paid_for_seller: {
    en: {
      title: 'Custom order {code} is paid: {total}',
      body: 'You already approved it. You can start making it.',
    },
    ta: {
      title: 'கஸ்டம் ஆர்டர் {code} பணம் செலுத்தப்பட்டது: {total}',
      body: 'நீங்கள் ஏற்கனவே ஒப்புதல் அளித்துவிட்டீர்கள். செய்யத் தொடங்கலாம்.',
    },
  },
  customise_question_for_buyer: {
    en: { title: '{shop} has a question about {item}', body: 'Reply so they can give a price.' },
    ta: {
      title: '{item} பற்றி {shop} ஒரு கேள்வி கேட்டுள்ளார்',
      body: 'விலை சொல்ல உங்கள் பதில் தேவை.',
    },
  },
  customise_approved_for_buyer: {
    en: {
      title: '{shop} approved your custom {item}: {price}',
      body: 'Pay within 48 hours to start the work.',
    },
    ta: {
      title: 'உங்கள் கஸ்டம் {item}: {shop} ஒப்புதல் அளித்தார், {price}',
      body: 'வேலை தொடங்க 48 மணி நேரத்துக்குள் பணம் செலுத்துங்கள்.',
    },
  },
  customise_changed_for_buyer: {
    en: {
      title: '{shop} sent a new offer for {item}: {price}',
      body: 'The price or the time is different. Check it before you pay.',
    },
    ta: {
      title: '{item}: {shop} புதிய விலை அனுப்பினார், {price}',
      body: 'விலை அல்லது நாட்கள் மாறியுள்ளது. பணம் செலுத்தும் முன் பாருங்கள்.',
    },
  },
  customise_declined_for_buyer: {
    en: {
      title: "{shop} can't make your custom {item}",
      body: 'Open the request to see why. You have not paid anything.',
    },
    ta: {
      title: 'உங்கள் கஸ்டம் {item}-ஐ {shop} செய்ய இயலவில்லை',
      body: 'காரணத்தைப் பார்க்கக் கோரிக்கையைத் திறக்கவும். நீங்கள் பணம் எதுவும் செலுத்தவில்லை.',
    },
  },
  customise_expired_for_buyer: {
    en: {
      title: 'Your custom request for {item} has closed',
      body: 'It was open for 48 hours. You can send it again.',
    },
    ta: {
      title: '{item} கஸ்டம் கோரிக்கை முடிந்தது',
      body: '48 மணி நேரம் முடிந்துவிட்டது. மீண்டும் அனுப்பலாம்.',
    },
  },
  customise_started_for_buyer: {
    en: { title: '{shop} started making order {code}', body: "We'll tell you when it is ready." },
    ta: {
      title: 'ஆர்டர் {code}: {shop} செய்யத் தொடங்கிவிட்டார்',
      body: 'தயாரானதும் சொல்கிறோம்.',
    },
  },
  // The message text is never put in a push or SMS (lock screens); the app shows it.
  chat_message: {
    en: { title: 'New message about order {code}', body: `Open ${APP_NAME} to read and reply.` },
    ta: {
      title: 'ஆர்டர் {code} பற்றிய புதிய செய்தி',
      body: `படித்துப் பதிலளிக்க ${APP_NAME}-ஐத் திறக்கவும்.`,
    },
  },
  // A reel staff looked at. The reason is shown in the app, not on a lock screen.
  reel_approved_for_seller: {
    en: { title: 'Your reel is live', body: 'Buyers can watch it now.' },
    ta: { title: 'உங்கள் ரீல் வெளியாகிவிட்டது', body: 'வாங்குபவர்கள் இப்போது பார்க்கலாம்.' },
  },
  reel_held_for_seller: {
    en: { title: 'Your reel is not shown to buyers', body: 'Open My reels to see why.' },
    ta: {
      title: 'உங்கள் ரீல் வாங்குபவர்களுக்குக் காட்டப்படவில்லை',
      body: 'காரணத்தை என் ரீல்ஸில் பார்க்கவும்.',
    },
  },
  // What staff decided about a shop. The reason is shown in the app, not on a lock screen.
  shop_open_for_seller: {
    en: { title: 'Your shop is open', body: 'Buyers can find it now. Publish your products.' },
    ta: {
      title: 'உங்கள் கடை திறந்துவிட்டது',
      body: 'வாங்குபவர்கள் இப்போது பார்க்கலாம். உங்கள் பொருட்களை வெளியிடுங்கள்.',
    },
  },
  shop_verified_for_seller: {
    en: { title: 'Your details are approved', body: 'You are now a verified maker.' },
    ta: {
      title: 'உங்கள் விவரங்கள் ஏற்கப்பட்டன',
      body: 'நீங்கள் இப்போது சரிபார்க்கப்பட்ட கைவினைஞர்.',
    },
  },
  shop_changes_for_seller: {
    en: {
      title: 'Your shop needs a correction',
      body: 'Open the app to see what to correct, then send it again.',
    },
    ta: {
      title: 'உங்கள் கடை விவரங்களில் ஒரு திருத்தம் தேவை',
      body: 'எதைத் திருத்த வேண்டும் என்பதைச் செயலியில் பார்த்து, மீண்டும் அனுப்புங்கள்.',
    },
  },
  shop_refused_for_seller: {
    en: { title: 'Your shop was not approved', body: 'Open the app to see why.' },
    ta: { title: 'உங்கள் கடை ஏற்கப்படவில்லை', body: 'காரணத்தைச் செயலியில் பார்க்கவும்.' },
  },
  shop_suspended_for_seller: {
    en: {
      title: 'Your shop is suspended',
      body: "Buyers can't see it now. Open the app to see why.",
    },
    ta: {
      title: 'உங்கள் கடை நிறுத்திவைக்கப்பட்டுள்ளது',
      body: 'வாங்குபவர்களுக்கு இப்போது தெரியாது. காரணத்தைச் செயலியில் பார்க்கவும்.',
    },
  },
  shop_reinstated_for_seller: {
    en: { title: 'Your shop is no longer suspended', body: 'It is paused. Open it when ready.' },
    ta: {
      title: 'உங்கள் கடையின் நிறுத்தம் நீக்கப்பட்டது',
      body: 'கடை இடைநிறுத்தத்தில் உள்ளது. தயாரானதும் திறக்கவும்.',
    },
  },
  // Shop chat (pre-order enquiries): the message text is never put in a push.
  shop_chat_message: {
    en: { title: 'New message from {shop}', body: 'Open the app to read and reply.' },
    ta: {
      title: '{shop} கடையிலிருந்து புதிய செய்தி',
      body: 'படித்துப் பதிலளிக்க செயலியைத் திறக்கவும்.',
    },
  },
  // The same push, when the recipient is the shop's owner.
  shop_chat_message_seller: {
    en: { title: 'A buyer sent you a message', body: 'Open the app to read and reply.' },
    ta: {
      title: 'ஒரு வாங்குபவர் உங்களுக்குச் செய்தி அனுப்பியுள்ளார்',
      body: 'படித்துப் பதிலளிக்க செயலியைத் திறக்கவும்.',
    },
  },
} satisfies Record<string, { en: Template; ta: Template }>;

export type NotificationTemplate = keyof typeof NOTIFICATION_TEMPLATES;

/** These also go by SMS when push can't reach the phone (money or a deadline is at stake). */
export const CRITICAL_TEMPLATES: ReadonlySet<NotificationTemplate> = new Set([
  'order_new_for_seller',
  'order_reminder_for_seller',
  'order_rejected_for_buyer',
  'order_cancelled_by_seller_for_buyer',
  'refund_processed_for_buyer',
  'dispute_opened_for_seller',
]);

export function renderNotification(
  key: NotificationTemplate,
  language: 'ta' | 'en',
  params: Record<string, string>,
): Template {
  const t = NOTIFICATION_TEMPLATES[key][language];
  const fill = (s: string) =>
    s.replace(/{(\w+)}/g, (_m, name: string) => {
      const v = params[name];
      if (v === undefined) throw new Error(`Missing notification param ${name} for ${key}`);
      return v;
    });
  return { title: fill(t.title), body: fill(t.body) };
}

export const notificationViewSchema = z.object({
  id: z.string().uuid(),
  template: z.string(),
  title: z.string(),
  body: z.string(),
  orderId: z.string().uuid().nullable(),
  /** Marketing notices open a product (prompts 24–25). */
  productId: z.string().uuid().nullable().optional(),
  /** Custom requests (prompt 26): the request a tap opens. */
  requestId: z.string().uuid().nullable().optional(),
  /** Shop chat: the conversation a tap opens. */
  conversationId: z.string().uuid().nullable().optional(),
  read: z.boolean(),
  createdAt: z.string(),
});
export type NotificationView = z.infer<typeof notificationViewSchema>;

/** An Expo push token for this device (registered after sign-in, removed before sign-out). */
export const pushTokenSchema = z.strictObject({
  token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{10,200}\]$/, 'Not an Expo push token'),
  platform: z.enum(['android', 'ios']),
});
export const removePushTokenSchema = pushTokenSchema.pick({ token: true });
