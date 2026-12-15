import { z } from 'zod';

/**
 * Gift in Trichy (prompt 28). Behind the `gifts` server flag. The sender pays at checkout for a
 * local-delivery order with no address; the recipient gets a link to a small web page where
 * they play the note, pick a delivery time and give their address. The sender never sees it.
 */
/** The recipient has this long after the order is made to choose a time, or it's refunded. */
export const GIFT_CLAIM_HOURS = 72;
/** The recipient's page (and the note) stays this long after delivery. */
export const GIFT_NOTE_DAYS = 7;
export const GIFT_CARD_MAX = 300;
/** Gift orders one sender may make in 24 hours (each texts someone new). */
export const GIFT_MAX_PER_DAY = 10;

export const indianMobileSchema = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ''))
  .transform((v) => (v.startsWith('+91') ? v.slice(3) : v.startsWith('0') ? v.slice(1) : v))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number'))
  .transform((v) => `+91${v}`);

export const giftInputSchema = z
  .strictObject({
    recipientName: z.string().trim().min(1).max(60),
    recipientPhone: indianMobileSchema,
    cardText: z.string().trim().min(1).max(GIFT_CARD_MAX).optional(),
    /** A ready `gift_voice_note` upload of the sender's (30 s at most). */
    voiceNoteId: z.string().uuid().optional(),
  })
  .refine((g) => !!g.cardText || !!g.voiceNoteId, {
    message: 'Add a voice note or a written card',
    path: ['cardText'],
  });
export type GiftInput = z.infer<typeof giftInputSchema>;

export const giftStatusSchema = z.enum(['awaiting_recipient', 'confirmed', 'cancelled']);
export type GiftStatus = z.infer<typeof giftStatusSchema>;

/** What the sender sees about their gift. Never the address or the handover code. */
export const giftViewSchema = z.object({
  recipientName: z.string(),
  status: giftStatusSchema,
  /** Until the recipient answers: the link to send them (also sent by SMS). */
  shareUrl: z.string().nullable(),
  claimBy: z.string(),
  deliverySlot: z.object({ start: z.string(), end: z.string() }).nullable(),
  hasVoiceNote: z.boolean(),
});
export type GiftView = z.infer<typeof giftViewSchema>;

/** The recipient's form on the web page (urlencoded). */
export const giftClaimSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(100).optional(),
  pincode: z.string().regex(/^6\d{5}$/, 'A Tamil Nadu pincode'),
  slotStart: z.iso.datetime({ offset: true }),
});
export type GiftClaim = z.infer<typeof giftClaimSchema>;

export type GiftMetrics = {
  days: number;
  giftOrders: number;
  confirmed: number;
  unclaimed: number;
  withVoiceNote: number;
  /** Recipients who made an account after getting a gift. */
  recipientsSignedUp: number;
};
