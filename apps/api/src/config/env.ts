import 'dotenv/config';
import { MAX_VIDEO_UPLOAD_BYTES } from '@xatu/shared';
import { z } from 'zod';

const serviceAccountSchema = z
  .object({
    project_id: z.string().min(1),
    client_email: z.string().min(1),
    private_key: z.string().min(1),
  })
  .transform((k) => ({
    projectId: k.project_id,
    clientEmail: k.client_email,
    privateKey: k.private_key,
  }));

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  /** Firebase project whose phone-auth ID tokens we accept. */
  FIREBASE_PROJECT_ID: z.string().min(1),
  /**
   * Service account key file (its JSON, on one line) for revocation checks at sign-in and for
   * deleting Firebase accounts. Unset: Google's Application Default Credentials are used.
   */
  FIREBASE_SERVICE_ACCOUNT: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .string()
      .transform((raw, ctx) => {
        const parsed = serviceAccountSchema.safeParse(parseJson(raw));
        if (parsed.success) return parsed.data;
        // Never include the value: this message is logged.
        ctx.addIssue({ code: 'custom', message: 'is not a service account key file' });
        return z.NEVER;
      })
      .optional(),
  ),
  /** HS256 secret for our own access tokens. At least 32 random characters. */
  JWT_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Set to 1 behind a load balancer so rate limits see the real client IP. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  /**
   * Local development only: accept "dev|<phone>|123456" instead of a Firebase token, so the
   * app can be run before a Firebase project exists. Refused when NODE_ENV=production.
   */
  /** Sentry error tracking. Leave empty to disable (local development). */
  SENTRY_DSN: z.union([z.string().url(), z.literal('')]).default(''),
  /** e.g. development, staging, production. Shown on every Sentry event. */
  SENTRY_ENVIRONMENT: z.string().default('development'),
  /** The commit this image was built from; the Dockerfile sets it. Empty on a laptop. */
  GIT_SHA: z
    .string()
    .regex(/^([0-9a-f]{40})?$/)
    .catch(''),
  /** Read by the console's engineering pages. The key is optional and read-only. */
  GITHUB_REPO: z
    .string()
    .regex(/^[\w.-]+\/[\w.-]+$/)
    .default('waggle712/Xatu'),
  GITHUB_TOKEN: z.string().default(''),
  /** Our own domain. The console may look only at addresses in it. */
  OWN_DOMAIN: z
    .string()
    .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)
    .default('varorapp.com'),
  /** PostHog project API key. Leave empty to disable analytics. */
  POSTHOG_API_KEY: z.string().default(''),
  POSTHOG_HOST: z.string().url().default('https://eu.i.posthog.com'),
  /** Public base URL of this API (used for local media URLs). */
  PUBLIC_API_URL: z.string().url().default('http://localhost:3000'),
  /** Run background workers (BullMQ) in this process. The API container sets false; the worker sets true. */
  RUN_WORKERS: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** local = files on disk (development, tests); r2 = Cloudflare R2 + image transformations. */
  MEDIA_STORAGE: z.enum(['local', 'r2']).default('local'),
  MEDIA_LOCAL_DIR: z.string().default('.media'),
  /** Signs local upload tickets. Defaults to a value derived from JWT_SECRET. */
  MEDIA_SIGNING_SECRET: z.string().min(32).optional(),
  R2_ACCOUNT_ID: z.string().default(''),
  R2_ACCESS_KEY_ID: z.string().default(''),
  R2_SECRET_ACCESS_KEY: z.string().default(''),
  R2_BUCKET: z.string().default(''),
  /** Cloudflare zone in front of the bucket with Image Transformations on, e.g. https://img.example.in */
  MEDIA_PUBLIC_BASE_URL: z.string().default(''),
  /**
   * Public web address for share links and their preview pages, e.g. https://example.in (no
   * trailing slash). Empty = share links use PUBLIC_API_URL (local development).
   */
  PUBLIC_WEB_URL: z.union([z.string().url(), z.literal('')]).default(''),
  /** Apple Developer Team ID for iOS universal links. Empty = no apple-app-site-association. */
  APPLE_TEAM_ID: z
    .string()
    .regex(/^([A-Z0-9]{10})?$/, 'APPLE_TEAM_ID is 10 capital letters or digits')
    .default(''),
  /**
   * SHA-256 fingerprints of the Android signing certificates (Play app signing key, plus the
   * upload key if wanted), comma separated, for Android App Links. Empty = no assetlinks.json.
   */
  ANDROID_CERT_SHA256: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((f) => f.trim().toUpperCase())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/, 'Bad SHA-256 fingerprint'))),
  /** Google Play page, once the app is public there. Empty = the website says it is coming. */
  PLAY_STORE_URL: z.union([z.string().url(), z.literal('')]).default(''),
  /** App Store page for the preview page's download button. Empty = no App Store button. */
  APP_STORE_URL: z.union([z.string().url(), z.literal('')]).default(''),
  /**
   * Build number of the newest app in each store. Older apps then say an update is there. Set it
   * only once everyone can install that build; 0 = no message.
   */
  ANDROID_LATEST_BUILD: z.coerce.number().int().min(0).default(0),
  IOS_LATEST_BUILD: z.coerce.number().int().min(0).default(0),
  /** Razorpay TEST-mode keys. Empty = payments switched off (503 payments_unavailable). */
  RAZORPAY_KEY_ID: z.string().default(''),
  RAZORPAY_KEY_SECRET: z.string().default(''),
  /** Webhook secret from Dashboard → Webhooks. Empty = webhooks refused with 503. */
  RAZORPAY_WEBHOOK_SECRET: z.string().default(''),
  RAZORPAY_API_URL: z.string().url().default('https://api.razorpay.com'),
  /** Derives pickup / handover codes. Defaults to a value derived from JWT_SECRET. */
  PICKUP_CODE_SECRET: z.string().min(32).optional(),
  /**
   * Encrypts staff authenticator secrets (prompt 20): 32 bytes, base64 (`openssl rand -base64 32`).
   * Required in production; in development it defaults to a value derived from JWT_SECRET.
   */
  STAFF_MFA_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'STAFF_MFA_KEY must be 32 bytes, base64')
    .optional(),
  /** Expo push (prompt 17). Optional access token for Expo's push service ("enhanced security"). */
  EXPO_ACCESS_TOKEN: z.string().default(''),
  EXPO_PUSH_URL: z.string().url().default('https://exp.host/--/api/v2/push/send'),
  /** SMS fallback for critical notices. Provider not chosen yet: 'fake' logs and sends nothing. */
  SMS_PROVIDER: z.enum(['fake']).default('fake'),
  /**
   * WhatsApp login codes (whatsapp_otp flag). fake = nothing is sent (development and tests; in
   * production it reports WhatsApp as unavailable, so the app uses SMS). meta = Meta Cloud API.
   */
  WHATSAPP_PROVIDER: z.enum(['fake', 'meta']).default('fake'),
  /** Meta Cloud API sender number id (WhatsApp Manager → API setup). Required for meta. */
  WHATSAPP_PHONE_NUMBER_ID: z
    .string()
    .regex(/^\d*$/, 'WHATSAPP_PHONE_NUMBER_ID is digits')
    .default(''),
  /** System-user access token with whatsapp_business_messaging. Required for meta. */
  WHATSAPP_ACCESS_TOKEN: z.string().default(''),
  /** Name of the approved Authentication template (copy-code button), in en and ta. */
  WHATSAPP_OTP_TEMPLATE: z.string().default(''),
  /** Most WhatsApp login codes sent per IST day, all users together; past it people get SMS. */
  WHATSAPP_OTP_DAILY_MAX: z.coerce.number().int().min(1).default(2000),
  /** Graph API version, e.g. v23.0, copied from the Meta dashboard. No default (Ruling 1). */
  WHATSAPP_GRAPH_VERSION: z
    .string()
    .regex(/^(v\d+\.\d+)?$/, 'WHATSAPP_GRAPH_VERSION looks like v23.0')
    .default(''),
  /**
   * Hashes login codes and client IPs. At least 32 random characters
   * (`openssl rand -base64 48`). Required in production; empty or unset in development and tests
   * means a fixed development value.
   */
  OTP_CODE_SECRET: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(32).optional()),
  /**
   * PAN / bank verification for seller KYC (prompt 19). No provider chosen yet: 'fake' accepts
   * any well-formed PAN and account, so it is refused in production. 'manual' is for a live site
   * that takes no payments: makers give their legal name and FSSAI number, staff check them, and
   * PAN and bank account are never collected. It can't run together with payment keys.
   */
  VERIFICATION_PROVIDER: z.enum(['fake', 'manual']).default('fake'),
  /** Staging only: lets a production-mode server use the fake verifier. Never on the real site. */
  ALLOW_FAKE_KYC: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Grievance officer (Consumer Protection (E-Commerce) Rules 2020), shown in the app. */
  /** Years order, tax and KYC records of deleted accounts are kept (CA to confirm the period). */
  RETENTION_YEARS: z.coerce.number().int().min(1).max(20).default(8),
  /** Seller Reels limits. */
  REELS_MAX_SECONDS: z.coerce.number().int().positive().default(90),
  REELS_MIN_SECONDS: z.coerce.number().int().positive().default(5),
  /** Must fit the upload request shape (MAX_VIDEO_UPLOAD_BYTES), or the app could never send it. */
  REELS_MAX_BYTES: z.coerce.number().int().positive().max(MAX_VIDEO_UPLOAD_BYTES).default(41943040),
  REELS_PER_DAY: z.coerce.number().int().positive().default(10),
  REELS_AUTOHIDE_REPORTS: z.coerce.number().int().positive().default(3),
  /** Nearby reels older than this are left out of the feed (Ruling 26). */
  REELS_FEED_MAX_AGE_DAYS: z.coerce.number().int().positive().max(3650).default(60),
  /** Legal entity shown in the privacy policy and terms (set before launch). */
  LEGAL_ENTITY_NAME: z.string().default(''),
  LEGAL_ENTITY_ADDRESS: z.string().default(''),
  /** Public support mailbox, shown on the website's support page. Empty = not shown. */
  SUPPORT_EMAIL: z.union([z.email(), z.literal('')]).default(''),
  GRIEVANCE_OFFICER_NAME: z.string().default(''),
  GRIEVANCE_OFFICER_DESIGNATION: z.string().default('Grievance Officer'),
  GRIEVANCE_OFFICER_EMAIL: z.string().default(''),
  GRIEVANCE_OFFICER_PHONE: z.string().default(''),
  GRIEVANCE_OFFICER_ADDRESS: z.string().default(''),
  AUTH_DEV_BYPASS: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof envSchema>;

/** Reads and validates environment variables once; fails fast with a clear message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${problems}`);
  }
  const d = parsed.data;
  if (
    d.FIREBASE_SERVICE_ACCOUNT &&
    d.FIREBASE_SERVICE_ACCOUNT.projectId !== d.FIREBASE_PROJECT_ID
  ) {
    throw new Error(
      'Invalid environment: FIREBASE_SERVICE_ACCOUNT belongs to another project than FIREBASE_PROJECT_ID',
    );
  }
  if (d.MEDIA_STORAGE === 'r2') {
    const missing = (
      [
        'R2_ACCOUNT_ID',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
        'R2_BUCKET',
        'MEDIA_PUBLIC_BASE_URL',
      ] as const
    ).filter((k) => !d[k]);
    if (missing.length)
      throw new Error(`Invalid environment: MEDIA_STORAGE=r2 needs ${missing.join(', ')}`);
  }
  if (d.MEDIA_STORAGE === 'local' && d.NODE_ENV === 'production') {
    throw new Error('Invalid environment: MEDIA_STORAGE=local is for development only');
  }
  // No real money until the pre-launch tests (prompt 22) pass and the lawyer and CA sign off.
  if (d.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
    throw new Error(
      'Invalid environment: live Razorpay keys are refused until launch sign-off (test mode only)',
    );
  }
  if (d.RAZORPAY_KEY_ID && !d.RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
    throw new Error('Invalid environment: RAZORPAY_KEY_ID must be a test key (rzp_test_...)');
  }
  if (!!d.RAZORPAY_KEY_ID !== !!d.RAZORPAY_KEY_SECRET) {
    throw new Error(
      'Invalid environment: set both RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or neither',
    );
  }
  // A fake verifier would mark any well-formed PAN and bank account as verified: payouts could
  // go to unchecked accounts.
  if (d.NODE_ENV === 'production' && d.VERIFICATION_PROVIDER === 'fake' && !d.ALLOW_FAKE_KYC) {
    throw new Error(
      'Invalid environment: the fake KYC verification provider is not allowed in production',
    );
  }
  // Manual checks collect no bank account, so a paid order could never be paid out to the maker.
  if (d.VERIFICATION_PROVIDER === 'manual' && d.RAZORPAY_KEY_ID) {
    throw new Error(
      'Invalid environment: VERIFICATION_PROVIDER=manual cannot be used with payments; choose a KYC provider first',
    );
  }
  // Its own secret in production: rotating JWT_SECRET must never change outstanding pickup codes.
  if (d.NODE_ENV === 'production' && !d.PICKUP_CODE_SECRET) {
    throw new Error('Invalid environment: PICKUP_CODE_SECRET is required in production');
  }
  if (d.NODE_ENV === 'production' && !d.STAFF_MFA_KEY) {
    throw new Error('Invalid environment: STAFF_MFA_KEY is required in production');
  }
  if (d.WHATSAPP_PROVIDER === 'meta') {
    const missing = (
      [
        'WHATSAPP_PHONE_NUMBER_ID',
        'WHATSAPP_ACCESS_TOKEN',
        'WHATSAPP_OTP_TEMPLATE',
        'WHATSAPP_GRAPH_VERSION',
      ] as const
    ).filter((k) => !d[k]);
    if (missing.length)
      throw new Error(`Invalid environment: WHATSAPP_PROVIDER=meta needs ${missing.join(', ')}`);
  }
  if (d.NODE_ENV === 'production' && !d.OTP_CODE_SECRET) {
    throw new Error('Invalid environment: OTP_CODE_SECRET is required in production');
  }
  if (parsed.data.AUTH_DEV_BYPASS && parsed.data.NODE_ENV === 'production') {
    throw new Error('Invalid environment: AUTH_DEV_BYPASS must never be enabled in production');
  }
  return parsed.data;
}

export const env = loadEnv();
