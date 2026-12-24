import type { OrderView, PaymentView } from '@xatu/shared';

/**
 * What to tell the buyer about their money. A cancelled order is known a moment before its payment
 * catches up on the server, so a paid, cancelled order already counts as "coming back".
 */
export function refundState(
  order: Pick<OrderView, 'status' | 'timeline'>,
  payment: Pick<PaymentView, 'status'> | null | undefined,
): 'coming' | 'refunded' | 'partly' | null {
  switch (payment?.status) {
    case 'refund_pending':
      return 'coming';
    case 'refunded':
      return 'refunded';
    case 'partially_refunded':
      return 'partly';
    case 'verified':
      return order.status.startsWith('cancelled') &&
        order.timeline.some((s) => s.status === 'placed')
        ? 'coming'
        : null;
    default:
      return null;
  }
}
