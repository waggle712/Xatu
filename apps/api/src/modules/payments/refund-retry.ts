const MINUTE = 60_000;
const LONGEST_MINUTES = 6 * 60;

/**
 * How long to wait after the nth try before sending a refund again: 1, 2, 4 … minutes, then every
 * 6 hours. There is no last try: the buyer's money must go back, and the usual cause (our Razorpay
 * balance is below the refund, because Razorpay keeps its fee) clears by itself when money comes in.
 */
export function refundRetryDelayMs(attempts: number): number {
  return Math.min(2 ** Math.max(attempts - 1, 0), LONGEST_MINUTES) * MINUTE;
}

/** Two tries of one refund are at least this far apart (a call to Razorpay gives up after 10 s). */
export const JUST_TRIED_MS = MINUTE;

/** A last-try time so long ago that the refund is due on the next pass, whatever its tries. */
export function longAgo(now = Date.now()): Date {
  return new Date(now - (LONGEST_MINUTES + 1) * MINUTE);
}

/** Tell us after about a quarter of an hour (5th try), then about once a day. */
export function shouldAlertStuckRefund(attempts: number): boolean {
  return attempts === 5 || (attempts > 10 && attempts % 4 === 0);
}
