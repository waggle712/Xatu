import { slotsFor } from '../../src/modules/orders/pickup.js';

/**
 * A pickup slot the server will accept for a test shop with no opening hours set (so the
 * default hours apply) and ready-stock products. The second slot, not the first, so a test
 * running right at a slot boundary can't see the first one drop out under it.
 */
export function testSlot(now = new Date()): string {
  const slots = slotsFor({}, [{ leadTimeDays: 0 }], now);
  return (slots[1] ?? slots[0])!.start.toISOString();
}

/** Adds a pickup slot to a pickup order body that has none. */
export function withSlot<T extends Record<string, unknown>>(body: T): T {
  return body.fulfilmentMode === 'pickup' && body.pickupSlotStart === undefined
    ? { ...body, pickupSlotStart: testSlot() }
    : body;
}
