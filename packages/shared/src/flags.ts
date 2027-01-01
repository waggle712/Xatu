import { z } from 'zod';

/**
 * Server feature flags and kill switches (prompts 23–30), stored in the API and changed from the
 * staff console (audited). The API enforces them; the app reads them from GET /me/flags. The
 * older PostHog flags (FEATURE_FLAGS in analytics.ts) stay for the features built before.
 * Features start OFF; kill switches start ON and staff turn them off to stop something at once.
 */
export const SERVER_FEATURES = [
  'fresh_today',
  'new_batch_push',
  'wishlist_alerts',
  'seller_nudges',
  'weekly_digest',
  'custom_requests',
  'festival_preorders',
  'gifts',
  'group_orders',
  'shop_chat',
  'reels',
  /** People can write comments under a reel (needs `reels`). */
  'reel_comments',
  /** Photos with product dots, on Home and category pages (staff and makers make them). */
  'collections',
  /** Login and deletion re-check codes on WhatsApp first, SMS as the backup. */
  'whatsapp_otp',
  /**
   * Bag, checkout, payment, maker orders and earnings, for every app build at once. Reads as off
   * while the server has no payment keys, whatever staff set.
   */
  'online_orders',
] as const;

export const KILL_SWITCHES = [
  'checkout',
  'seller_signups',
  'push_campaigns',
  /** New "Customise this product" requests (open ones carry on). */
  'custom_products',
  /** New reels wait for staff to approve them. Off: they go live as soon as they are posted. */
  'reel_review',
  /** The garland, card and greeting of a festival in the app. */
  'festival_themes',
  /** The two small games on Home: today's kolam and "Which do you like?". */
  'play',
] as const;
export type KillSwitchKey = (typeof KILL_SWITCHES)[number];

export const FLAG_KEYS = [...SERVER_FEATURES, ...KILL_SWITCHES] as const;
export type FlagKey = (typeof FLAG_KEYS)[number];
export const flagKeySchema = z.enum(FLAG_KEYS);

export const isKillSwitch = (key: FlagKey): boolean =>
  (KILL_SWITCHES as readonly string[]).includes(key);

/** What a flag is when nobody has set it: features off, kill switches on (nothing stopped). */
export const flagDefault = (key: FlagKey): boolean => isKillSwitch(key);

/** The flags as the app sees them: each one on or off for the signed-in person. */
export type FlagsView = Record<FlagKey, boolean>;

export const setFlagSchema = z
  .object({
    enabled: z.boolean(),
    /** Share of people who get the feature, 0–100, by a stable hash of the person. */
    rolloutPercent: z.number().int().min(0).max(100).default(100),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();
export type SetFlag = z.infer<typeof setFlagSchema>;

export type FlagAdminView = {
  key: FlagKey;
  killSwitch: boolean;
  enabled: boolean;
  rolloutPercent: number;
  updatedAt: string | null;
  updatedById: string | null;
  updatedByName: string | null;
  reason: string | null;
};
