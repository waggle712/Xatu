import { z } from 'zod';
import { CUSTOM_MAX_BUDGET_PAISE } from './customs.ts';
import type { Image } from './media.ts';

/**
 * Customise this product: the maker sets what can be changed, the buyer asks, the maker approves
 * the price and days, and only then the buyer pays. See
 * docs/superpowers/specs/2026-12-23-customise-product-design.md.
 */
export const CUSTOMISE_MAX_OPTIONS = 5;
export const CUSTOMISE_MAX_CHOICES = 12;
export const CUSTOMISE_MAX_TEXT = 100;
export const CUSTOMISE_MAX_NOTE = 1000;
export const CUSTOMISE_MAX_QUANTITY = 20;
export const CUSTOMISE_MAX_DAYS = 60;
export const CUSTOMISE_MAX_OPEN = 5;
export const CUSTOMISE_MAX_MESSAGES = 30;
/** Each side has this long to answer, and the buyer this long to pay. */
export const CUSTOMISE_REPLY_HOURS = 48;
export const CUSTOMISE_MAX_TOTAL_PAISE = CUSTOM_MAX_BUDGET_PAISE;

const key = z.string().regex(/^[a-z0-9]{1,16}$/, 'Letters and numbers only');
const extraPaise = z.number().int().min(0).max(CUSTOMISE_MAX_TOTAL_PAISE);
const days = z.number().int().min(1).max(CUSTOMISE_MAX_DAYS);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'A date like 2027-01-14');
const words = (max: number) => z.string().trim().min(1).max(max);

export const customiseOptionKindSchema = z.enum(['colour', 'size', 'material', 'other']);
export type CustomiseOptionKind = z.infer<typeof customiseOptionKindSchema>;
export const customisePhotoSchema = z.enum(['off', 'optional', 'required']);
export type CustomisePhoto = z.infer<typeof customisePhotoSchema>;

const customiseOptionSchema = z.strictObject({
  id: key,
  kind: customiseOptionKindSchema,
  /** Needed for `other`; the app names colour, size and material itself. */
  label: words(40).nullable(),
  required: z.boolean(),
  choices: z
    .array(z.strictObject({ id: key, label: words(40), extraPaise }))
    .min(1)
    .max(CUSTOMISE_MAX_CHOICES),
});
export type CustomiseOption = z.infer<typeof customiseOptionSchema>;

const customiseTextSchema = z.strictObject({
  /** What to write, e.g. "Name to engrave". Null: the app says "Name or text". */
  label: words(40).nullable(),
  maxLength: z.number().int().min(1).max(CUSTOMISE_MAX_TEXT),
  required: z.boolean(),
  extraPaise,
});

/** What a maker sets for one product. */
export const customiseSettingsSchema = z
  .strictObject({
    enabled: z.boolean(),
    description: words(500).nullable(),
    options: z.array(customiseOptionSchema).max(CUSTOMISE_MAX_OPTIONS),
    text: customiseTextSchema.nullable(),
    photo: customisePhotoSchema,
    allowNote: z.boolean(),
    /** Added to every customised piece. */
    feePaise: extraPaise,
    minDays: days,
    maxDays: days,
    restrictions: words(500).nullable(),
  })
  .superRefine((s, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    if (s.maxDays < s.minDays) issue(['maxDays'], 'The longest time is shorter than the shortest.');
    if (new Set(s.options.map((o) => o.id)).size !== s.options.length) {
      issue(['options'], 'Each option needs its own id.');
    }
    s.options.forEach((o, i) => {
      if (o.kind === 'other' && !o.label) issue(['options', i, 'label'], 'Name this option.');
      if (new Set(o.choices.map((c) => c.id)).size !== o.choices.length) {
        issue(['options', i, 'choices'], 'Each choice needs its own id.');
      }
    });
    if (s.enabled && s.options.length === 0 && !s.text && s.photo === 'off' && !s.allowNote) {
      issue(['enabled'], 'Add at least one thing buyers can change.');
    }
  });
export type CustomiseSettings = z.infer<typeof customiseSettingsSchema>;

/** What the buyer picked. `choices` maps an option id to a choice id. */
export interface CustomisePicks {
  choices: Record<string, string>;
  text?: string | undefined;
  note?: string | undefined;
  photoId?: string | undefined;
}

export const createCustomisationSchema = z.strictObject({
  productId: z.string().uuid(),
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(CUSTOMISE_MAX_QUANTITY),
  choices: z.record(key, key),
  text: z.string().trim().max(CUSTOMISE_MAX_TEXT).optional(),
  note: z.string().trim().max(CUSTOMISE_MAX_NOTE).optional(),
  photoId: z.string().uuid().optional(),
  neededBy: isoDate.optional(),
  /** The estimate the buyer saw. The server works it out again and refuses if it differs. */
  expectedTotalPaise: z.number().int().min(0),
});
export type CreateCustomisation = z.infer<typeof createCustomisationSchema>;

export const customisationOfferSchema = z.strictObject({
  /** For all pieces together. */
  pricePaise: z.number().int().min(100).max(CUSTOMISE_MAX_TOTAL_PAISE),
  days,
  note: z.string().trim().max(500).optional(),
});
export type CustomisationOffer = z.infer<typeof customisationOfferSchema>;
export const customisationDeclineSchema = z.strictObject({ reason: words(300) });
export const customisationMessageSchema = z.strictObject({ body: words(1000) });
/** The offer the buyer is saying yes to; refused if the maker has changed it since. */
export const customisationAcceptSchema = z.strictObject({
  pricePaise: z.number().int(),
  days: z.number().int(),
});
export type CustomisationAccept = z.infer<typeof customisationAcceptSchema>;

export type CustomiseProblem = { field: string; problem: 'missing' | 'unknown' | 'too_long' };

/** What still stops this request, in form order. Empty: it can be sent. */
export function customiseProblems(
  s: Pick<CustomiseSettings, 'options' | 'text' | 'photo' | 'allowNote'>,
  picks: CustomisePicks,
): CustomiseProblem[] {
  const out: CustomiseProblem[] = [];
  for (const o of s.options) {
    const picked = picks.choices[o.id];
    if (picked === undefined) {
      if (o.required) out.push({ field: `option:${o.id}`, problem: 'missing' });
    } else if (!o.choices.some((c) => c.id === picked)) {
      out.push({ field: `option:${o.id}`, problem: 'unknown' });
    }
  }
  for (const id of Object.keys(picks.choices)) {
    if (!s.options.some((o) => o.id === id)) {
      out.push({ field: `option:${id}`, problem: 'unknown' });
    }
  }
  const text = picks.text?.trim() ?? '';
  if (text && !s.text) out.push({ field: 'text', problem: 'unknown' });
  if (s.text && !text && s.text.required) out.push({ field: 'text', problem: 'missing' });
  if (s.text && text.length > s.text.maxLength) out.push({ field: 'text', problem: 'too_long' });
  if (picks.photoId && s.photo === 'off') out.push({ field: 'photo', problem: 'unknown' });
  if (!picks.photoId && s.photo === 'required') out.push({ field: 'photo', problem: 'missing' });
  if (picks.note?.trim() && !s.allowNote) out.push({ field: 'note', problem: 'unknown' });
  return out;
}

export type CustomisationLine = {
  kind: 'variant' | CustomiseOptionKind | 'text';
  /** The maker's own heading, if any; the app names the rest. */
  label: string | null;
  value: string;
  extraPaise: number;
};

/** The choices in words with their prices, as they are now. Call after `customiseProblems`. */
export function customiseLines(
  s: Pick<CustomiseSettings, 'options' | 'text'>,
  picks: CustomisePicks,
  variantLabel: string | null,
): CustomisationLine[] {
  const lines: CustomisationLine[] = [];
  if (variantLabel) {
    lines.push({ kind: 'variant', label: null, value: variantLabel, extraPaise: 0 });
  }
  for (const o of s.options) {
    const c = o.choices.find((x) => x.id === picks.choices[o.id]);
    if (c) lines.push({ kind: o.kind, label: o.label, value: c.label, extraPaise: c.extraPaise });
  }
  const text = picks.text?.trim();
  if (s.text && text) {
    lines.push({ kind: 'text', label: s.text.label, value: text, extraPaise: s.text.extraPaise });
  }
  return lines;
}

/** Base price, the fee and every extra, for all pieces. The app shows it; the server decides it. */
export function customiseEstimate(
  basePaise: number,
  feePaise: number,
  lines: CustomisationLine[],
  quantity: number,
): number {
  return (basePaise + feePaise + lines.reduce((sum, l) => sum + l.extraPaise, 0)) * quantity;
}

export type CustomisationStatus =
  | 'requested'
  | 'question'
  | 'offered'
  | 'accepted'
  | 'ordered'
  | 'declined'
  | 'cancelled'
  | 'expired';
export const CUSTOMISATION_OPEN: CustomisationStatus[] = [
  'requested',
  'question',
  'offered',
  'accepted',
];

/** The agreed details on a paid order. Never changes. */
export const customisationSnapshotSchema = z.object({
  requestId: z.string().uuid(),
  quantity: z.number().int(),
  lines: z.array(
    z.object({
      kind: z.enum(['variant', 'colour', 'size', 'material', 'other', 'text']),
      label: z.string().nullable(),
      value: z.string(),
      extraPaise: z.number().int(),
    }),
  ),
  note: z.string().nullable(),
  hasPhoto: z.boolean(),
  estimatePaise: z.number().int(),
  pricePaise: z.number().int(),
  days: z.number().int(),
  makerNote: z.string().nullable(),
  agreedAt: z.string(),
});
export type CustomisationSnapshot = z.infer<typeof customisationSnapshotSchema>;

export type CustomisationView = {
  id: string;
  status: CustomisationStatus;
  product: { id: string; title: string; titleTa: string | null; photo: Image | null };
  shop: { handle: string; businessName: string; areaName: string | null };
  /** Only the maker sees it. Never a phone number or address. */
  buyerName: string | null;
  quantity: number;
  lines: CustomisationLine[];
  note: string | null;
  photoUrl: string | null;
  neededBy: string | null;
  estimatePaise: number;
  minDays: number;
  maxDays: number;
  offer: {
    pricePaise: number;
    days: number;
    note: string | null;
    /** Not what was asked: another price, or longer than the product says. */
    changed: boolean;
  } | null;
  declineReason: string | null;
  messages: { id: string; from: 'buyer' | 'maker'; body: string; at: string }[];
  /** When this step runs out; null once it is over. */
  expiresAt: string | null;
  orderId: string | null;
  createdAt: string;
};

/** The item is in the bag, or a checkout for it is already waiting for payment. */
export type AcceptCustomisationResult = { variantId: string | null; orderId: string | null };
