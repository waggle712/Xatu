/** The parts of a maker's payout in paise. Gross minus the four deductions is always net. */
export interface PayoutParts {
  /** What buyers paid: items and delivery, less refunds. */
  grossPaise: number;
  commissionPaise: number;
  commissionGstPaise: number;
  tcsPaise: number;
  tdsPaise: number;
  /** What the maker gets. */
  netPaise: number;
}

/** checking = our team looks at it; sending = approved, on its way to the bank; paid = done. */
export type PayoutStatus = 'checking' | 'sending' | 'paid';

export interface SellerPayout extends PayoutParts {
  id: string;
  /** The day it was made, YYYY-MM-DD (India). */
  day: string;
  status: PayoutStatus;
  orders: number;
  paidAt: string | null;
  /** The bank's transfer reference, once paid. */
  reference: string | null;
}

/** A maker's own earnings (GET /seller/earnings). */
export interface SellerEarnings {
  /** Finished orders that are not in a payout yet, with today's deductions. */
  waiting: PayoutParts & { orders: number };
  /** Finished orders with a problem or refund still being decided; not counted in `waiting`. */
  underReviewOrders: number;
  /** Net of the payouts made but not paid yet. */
  onTheWayPaise: number;
  /** Net of every payout paid so far. */
  paidPaise: number;
  /** Our team has paused this shop's payouts. */
  payoutsPaused: boolean;
  /** Newest first, at most 60. */
  payouts: SellerPayout[];
}
