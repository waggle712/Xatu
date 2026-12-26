import Constants from 'expo-constants';

/** Base URL of the Xatu API. Set EXPO_PUBLIC_API_URL in apps/mobile/.env. */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000').replace(
  /\/$/,
  '',
);

/** 'firebase' when the native Firebase config files were present at build time, else 'dev'. */
export const AUTH_MODE: 'firebase' | 'dev' =
  (Constants.expoConfig?.extra as { authMode?: 'firebase' | 'dev' } | undefined)?.authMode ?? 'dev';

/**
 * Base of share links (https://<domain>/p/<id>). Set EXPO_PUBLIC_WEB_URL to the link domain
 * before launch; until then links point at the API, which serves the same preview pages.
 */
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || API_URL).replace(/\/$/, '');

/** Where "Write to support" sends mail. Empty until there is a real mailbox: the row stays hidden. */
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '';

/**
 * Test switches below work only in development and in staging builds (EXPO_PUBLIC_APP_ENV=staging,
 * the test server). A production build ignores them, whatever is set when it is built.
 */
const TEST_SWITCHES = __DEV__ || process.env.EXPO_PUBLIC_APP_ENV === 'staging';

/**
 * Skip Firebase's device check (Play Integrity / reCAPTCHA) so the Firebase test phone numbers
 * work on emulators and on phones that installed the APK directly. Real numbers fail while it is on.
 */
export const FIREBASE_TEST_NUMBERS_ONLY =
  TEST_SWITCHES && process.env.EXPO_PUBLIC_FIREBASE_TEST_NUMBERS_ONLY === 'true';

/** EXPO_PUBLIC_FLAG_OVERRIDES="seller_onboarding,checkout" turns feature flags on without PostHog. */
export const FLAG_OVERRIDES: string[] = TEST_SWITCHES
  ? (process.env.EXPO_PUBLIC_FLAG_OVERRIDES ?? '')
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean)
  : [];
