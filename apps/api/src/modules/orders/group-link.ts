import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';

/**
 * Order Together (prompt 29): a group's share link is /together/<group id>.<mac>. The mac is a
 * keyed hash of the id, so a link can't be guessed from another group's.
 */
const secret =
  env.PICKUP_CODE_SECRET ??
  createHmac('sha256', env.JWT_SECRET).update('pickup-code').digest('hex');

const macOf = (id: string) =>
  createHmac('sha256', secret).update(`group-link:${id}`).digest('base64url').slice(0, 22);

export function groupToken(id: string): string {
  return `${id}.${macOf(id)}`;
}

export function groupShareUrl(id: string): string {
  return `${env.PUBLIC_WEB_URL || env.PUBLIC_API_URL}/together/${groupToken(id)}`;
}

/** The group id in a token, or null if the token is not one we made. */
export function groupIdFromToken(token: string): string | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!m) return null;
  const a = Buffer.from(macOf(m[1]!));
  const b = Buffer.from(m[2]!);
  return a.length === b.length && timingSafeEqual(a, b) ? m[1]! : null;
}
