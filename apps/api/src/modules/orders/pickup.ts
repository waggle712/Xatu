import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { type OpeningHours, type PickupSlot, pickupSlots, WEEKDAYS } from '@xatu/shared';
import { env } from '../../config/env.js';

/**
 * A shop that hasn't set opening hours yet still gets pickup slots, 10:00-19:00 every day (IST),
 * so pickup orders keep working; the maker can change the hours in their shop settings.
 */
export const DEFAULT_PICKUP_HOURS: OpeningHours = Object.fromEntries(
  WEEKDAYS.map((d) => [d, [{ open: '10:00', close: '19:00' }]]),
);

function hasHours(hours: OpeningHours): boolean {
  return Object.values(hours).some((ranges) => (ranges?.length ?? 0) > 0);
}

/** The pickup slots a buyer may choose for these lines from this shop. The server's only source. */
export function slotsFor(
  hours: OpeningHours,
  lines: { leadTimeDays: number }[],
  now = new Date(),
): PickupSlot[] {
  return pickupSlots({
    hours: hasHours(hours) ? hours : DEFAULT_PICKUP_HOURS,
    now,
    leadTimeDays: Math.max(0, ...lines.map((l) => l.leadTimeDays)),
  });
}

// ───────────────────────────── Pickup / handover code ─────────────────────────────

const secret =
  env.PICKUP_CODE_SECRET ??
  createHmac('sha256', env.JWT_SECRET).update('pickup-code').digest('hex');

export const PICKUP_CODE_MAX_ATTEMPTS = 5;

/** A fresh nonce for an order's code (stored; the code itself never is). */
export function newCodeNonce(): string {
  return randomBytes(16).toString('base64url');
}

/** The 6-digit code for an order: a keyed hash of (order id, nonce). Only the buyer is shown it. */
export function pickupCode(orderId: string, nonce: string): string {
  const mac = createHmac('sha256', secret).update(`code:${orderId}:${nonce}`).digest();
  return String(mac.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

/** What is stored: a keyed hash of the code, so a database leak alone doesn't reveal codes. */
export function pickupCodeHash(orderId: string, code: string): string {
  return createHmac('sha256', secret).update(`hash:${orderId}:${code}`).digest('hex');
}

/** Constant-time comparison of a typed code with the stored hash. */
export function pickupCodeMatches(orderId: string, typed: string, storedHash: string): boolean {
  const a = Buffer.from(pickupCodeHash(orderId, typed), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
