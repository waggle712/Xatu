import 'server-only';

/** The API, reached from the console's server only (never exposed to the browser). */
export const API_BASE = (process.env.ADMIN_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const PRODUCTION = process.env.NODE_ENV === 'production';

export const SESSION_COOKIE = 'varor_admin';
/** The phone sign-in between step 1 and the authenticator code (10 minutes). */
export const PENDING_COOKIE = 'varor_admin_pending';
export const SESSION_MAX_AGE = 12 * 60 * 60;
export const PENDING_MAX_AGE = 10 * 60;

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: PRODUCTION,
  path: '/',
  maxAge,
});
