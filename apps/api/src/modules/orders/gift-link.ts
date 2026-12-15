import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';

/**
 * Gift in Trichy (prompt 28): the recipient's link is /g/<gift id>.<mac>. The mac is a keyed hash
 * of the id, so a link can't be guessed or altered, and nothing secret is stored.
 */
const secret =
  env.PICKUP_CODE_SECRET ??
  createHmac('sha256', env.JWT_SECRET).update('pickup-code').digest('hex');

const macOf = (giftId: string) =>
  createHmac('sha256', secret).update(`gift-link:${giftId}`).digest('base64url').slice(0, 22);

const webBase = () => env.PUBLIC_WEB_URL || env.PUBLIC_API_URL;

export function giftLink(giftId: string): string {
  return `${webBase()}/g/${giftId}.${macOf(giftId)}`;
}

/** The gift id in a link token, or null if the token is not one we made. */
export function giftIdFromToken(token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const a = Buffer.from(macOf(m[1]!));
  const b = Buffer.from(m[2]!);
  return a.length === b.length && timingSafeEqual(a, b) ? m[1]! : null;
}

/** A keyed hash of a recipient's phone, kept to count later sign-ups after the number is cleared. */
export function phoneHash(phone: string): string {
  return createHmac('sha256', secret).update(`gift-phone:${phone}`).digest('hex');
}
