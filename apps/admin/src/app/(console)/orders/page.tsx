'use client';

import {
  type AdminOrderRow,
  type AdminSellerDetail,
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  type RefundView,
  type WaitingRefund,
} from '@xatu/shared';
import { Package, ShoppingBag, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  DateField,
  SearchField,
  SelectField,
  useFilters,
  withQuery,
} from '@/components/ui/filters';
import {
  Button,
  Card,
  Kpi,
  Notice,
  PageHeader,
  Status,
  Thumb,
  Who,
} from '@/components/ui/primitives';
import { useData, useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago, count, day, money, plural } from '@/lib/client/format';
import { FULFILMENT, statusLabel } from '@/lib/client/labels';

const KEYS = ['q', 'status', 'payment', 'mode', 'from', 'to', 'shop', 'refund'] as const;
const sum = (n: Record<string, number>, keys: string[]) =>
  keys.reduce((a, k) => a + (n[k] ?? 0), 0);

export default function Orders() {
  const { values: f, set, any } = useFilters(KEYS);
  const { counts, refresh } = useCounts();
  const mayRetry = useMay()('POST /admin/refunds/:id/retry');
  const [again, setAgain] = useState<WaitingRefund | null>(null);
  const { shop, ...rest } = f;
  const list = useList<AdminOrderRow>(withQuery('orders', { ...rest, sellerId: shop }));
  const waiting = useList<WaitingRefund>('refunds/waiting');
  const maker = useData<AdminSellerDetail>(shop ? `sellers/${shop}` : null);
  const search = useCallback((q: string) => set({ q }), [set]);
  const n = counts?.orders;
  return (
    <>
      <PageHeader
        title="Orders and refunds"
        lead="Payments are confirmed by Razorpay, never by hand. Open an order to see its payment, delivery and refunds."
      />
      <div className="stack loose">
        {n && counts && (
          <div className="kpis">
            <Kpi
              label="Waiting for the maker"
              value={count(n.placed ?? 0)}
              href="/orders?status=placed"
            />
            <Kpi
              label="Being made or delivered"
              value={count(
                sum(n, ['accepted', 'preparing', 'ready_for_pickup', 'out_for_delivery']),
              )}
            />
            <Kpi
              label="Completed"
              value={count(n.completed ?? 0)}
              href="/orders?status=completed"
            />
            <Kpi
              label="Refunds to approve"
              value={count(counts.refunds.toApprove)}
              href="/orders?refund=to_approve"
              alert={counts.refunds.toApprove > 0}
            />
            <Kpi
              label="Refunds not sent"
              value={count(counts.refunds.notSent)}
              note={counts.refunds.notSent ? 'Listed below' : 'All reached the buyers'}
              alert={counts.refunds.notSent > 0}
            />
          </div>
        )}
        {(waiting.state === 'error' || waiting.items.length > 0) && (
          <Card
            title="Refunds not sent yet"
            note="The buyer does not have this money back yet. Refunds Razorpay refused are tried again by themselves; the usual cause is a low Razorpay balance, so add funds there. A failed one needs a person, and the maker’s payout for that order waits."
            flush
          >
            <ListView
              {...waiting}
              bare
              caption="Refunds not sent yet"
              rowKey={(r) => r.id}
              empty="No refunds are waiting"
              columns={[
                {
                  label: 'Order',
                  cell: (r) => (
                    <Link className="row-link strong" href={`/orders/${r.orderId}`}>
                      {r.orderCode}
                    </Link>
                  ),
                },
                { label: 'Razorpay says', cell: (r) => r.failureReason ?? 'No reason given' },
                { label: 'Tries', end: true, cell: (r) => r.attempts },
                {
                  label: 'Next try',
                  cell: (r) => (r.nextTryAt ? when(r.nextTryAt) : 'Needs a person'),
                },
                { label: 'Amount', end: true, cell: (r) => money(r.amountPaise) },
                ...(mayRetry
                  ? [
                      {
                        label: '',
                        end: true,
                        cell: (r: WaitingRefund) => (
                          <Button size="sm" onClick={() => setAgain(r)}>
                            Try again<span className="sr-only"> for {r.orderCode}</span>
                          </Button>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
        )}
        <div>
          <div className="toolbar">
            <SearchField
              label="Search"
              placeholder="Order code, shop or phone number"
              value={f.q}
              onChange={search}
            />
            <SelectField
              label="Order"
              value={f.status}
              onChange={(status) => set({ status })}
              options={[
                ['', 'Any state'],
                ...ORDER_STATUSES.filter((s) => s !== 'draft').map(
                  (s) => [s, statusLabel('order', s).label] as const,
                ),
              ]}
            />
            <SelectField
              label="Payment"
              value={f.payment}
              onChange={(payment) => set({ payment })}
              options={[
                ['', 'Any payment'],
                ...PAYMENT_STATUSES.map((s) => [s, statusLabel('payment', s).label] as const),
              ]}
            />
            <SelectField
              label="Delivery"
              value={f.mode}
              onChange={(mode) => set({ mode })}
              options={[['', 'Any way'], ...Object.entries(FULFILMENT)]}
            />
            <DateField
              label="From"
              value={f.from}
              max={f.to || undefined}
              onChange={(from) => set({ from })}
            />
            <DateField
              label="To"
              value={f.to}
              min={f.from || undefined}
              onChange={(to) => set({ to })}
            />
            {any && (
              <Button
                variant="quiet"
                icon={X}
                onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, ''])))}
              >
                Clear
              </Button>
            )}
          </div>
          {(shop || f.refund) && (
            <div style={{ marginBottom: '1rem' }}>
              <Notice>
                {f.refund && 'Only orders with a refund that waits for approval. '}
                {shop && `Only orders from ${maker.data?.businessName ?? 'one shop'}. `}
              </Notice>
            </div>
          )}
          <ListView
            {...list}
            caption="Orders"
            rowKey={(o) => o.id}
            empty={any ? 'No orders match' : 'No orders yet'}
            emptyIcon={ShoppingBag}
            columns={[
              {
                label: 'Order',
                cell: (o) => (
                  <Who
                    photo={<Thumb src={o.item?.photoUrl} icon={Package} />}
                    href={`/orders/${o.id}`}
                    title={o.code}
                    sub={
                      o.item
                        ? `${o.item.title}${o.item.more ? ` and ${plural(o.item.more, 'more item')}` : ''}`
                        : undefined
                    }
                  />
                ),
              },
              {
                label: 'Buyer',
                wide: true,
                cell: (o) =>
                  o.buyer.name || o.buyer.phone ? (
                    <>
                      {o.buyer.name ?? 'No name yet'}
                      <div className="muted small">{o.buyer.phone}</div>
                    </>
                  ) : (
                    <span className="muted">Hidden for your role</span>
                  ),
              },
              { label: 'Maker', wide: true, cell: (o) => o.shop.businessName },
              {
                label: 'Placed',
                cell: (o) => <span title={when(o.createdAt)}>{ago(o.createdAt)}</span>,
              },
              {
                label: 'Delivery',
                wide: true,
                cell: (o) => FULFILMENT[o.fulfilmentMode] ?? o.fulfilmentMode,
              },
              {
                label: 'Payment',
                cell: (o) =>
                  o.paymentStatus ? (
                    <Status kind="payment" value={o.paymentStatus} />
                  ) : (
                    <span className="muted">None</span>
                  ),
              },
              { label: 'State', cell: (o) => <Status kind="order" value={o.status} /> },
              { label: 'Total', end: true, cell: (o) => money(o.totalPaise) },
            ]}
          />
          {f.from && f.to && f.from > f.to && (
            <p className="error">The first day is after the last day ({day(f.from)}).</p>
          )}
        </div>
      </div>
      {again && (
        <ConfirmAction
          title={`Try the refund for ${again.orderCode} again`}
          lead={
            again.status === 'failed'
              ? `Razorpay is asked first whether ${money(again.amountPaise)} went back after all. If not, a new refund for the same amount is sent.`
              : `${money(again.amountPaise)} is sent to Razorpay again within a minute or two. If the balance there is low, add funds first.`
          }
          label="Try again"
          path={`refunds/${again.id}/retry`}
          body={(reason) => ({ reason })}
          reasonHint="What changed since the last try? Kept in the audit log."
          done={(r: RefundView) =>
            r.id === again.id && again.status === 'failed'
              ? 'Razorpay already has this refund. Nothing new was sent.'
              : 'The refund will be sent again in a minute or two'
          }
          onClose={() => setAgain(null)}
          onDone={() => {
            waiting.reload();
            refresh();
          }}
        />
      )}
    </>
  );
}
