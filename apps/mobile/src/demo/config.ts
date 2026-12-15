/**
 * Demo mode (UI/UX testing builds): the app runs entirely on local demo data. No server, no
 * real sign-in, no real payments. Turned on with EXPO_PUBLIC_DEMO_MODE=true at build time;
 * off, the app talks to the real API exactly as before.
 */
export const DEMO_MODE = process.env.EXPO_PUBLIC_DEMO_MODE === 'true';

/** The one code that works on the demo OTP screen. */
export const DEMO_OTP = '123456';
