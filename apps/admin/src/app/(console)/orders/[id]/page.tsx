'use client';

import { type AdminOrderDetail, type RefundView, REFUND_LIMIT_PAISE } from '@xatu/shared';
import { Package, Receipt, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Facts,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
  Status,
  Thumb,
  Timeline,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { calendarDay, money, percent, toPaise } from '@/lib/client/format';
import { DISPUTE_REASON, FULFILMENT, statusLabel } from '@/lib/client/labels';

const BY = { buyer: 'by the buyer', maker: 'by the maker', staff: 'by staff', system: '' };
const REFUND_KIND: Record<string, string> = {
  order_cancelled: 'The order was cancelled',
  never_placed: 'Paid too late, so no order was placed',
  staff: 'Refund by staff',
};
export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const { refresh } = useCounts();
  const order = useData<AdminOrderDetail>(`orders/${id}`);
  const refunds = useData<{ items: RefundView[] }>(`orders/${id}/refunds`);
  const [refunding, setRefunding] = useState(false);
  const o = order.data;
  useCrumb(o?.code);
  const error = order.error || refunds.error;
  const reload = () => {
    order.reload();
    refunds.reload();
    refresh();
  };
  if (error || !o || !refunds.data) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const list = refunds.data.items;
  // Rejected and failed refunds gave nothing back, so that money can still be refunded.
  const given = list
    .filter((r) => !['rejected', 'failed'].includes(r.status))
    .reduce((a, r) => a + r.amountPaise, 0);
  const asked = list.filter((r) => r.status === 'requested').reduce((a, r) => a + r.amountPaise, 0);
  const left = Math.max(0, o.totalPaise - given);
  const refundable = ['completed', 'partially_refunded'].includes(o.status);
  const slot = o.pickupSlotStart
    ? `${when(o.pickupSlotStart)}${o.pickupSlotEnd ? ` to ${when(o.pickupSlotEnd).split(', ').at(-1)}` : ''}`
    : null;
  return (
    <>
      <PageHeader
        title={o.code}
        lead={`Placed ${when(o.createdAt)}`}
        badges={
          <>
            <Status kind="order" value={o.status} />
            {o.gift && <Badge tone="info">Gift</Badge>}
          </>
        }
        actions={
          refundable &&
          !o.settlement &&
          left > 0 &&
          may('POST /admin/orders/:id/refunds') && (
            <Button variant="danger" icon={Undo2} onClick={() => setRefunding(true)}>
              Refund
            </Button>
          )
        }
      />
      <div className="stack loose">
        {o.dispute && (
          <Notice
            tone={['awaiting_seller', 'under_review'].includes(o.dispute.status) ? 'warn' : 'info'}
          >
            Dispute: {DISPUTE_REASON[o.dispute.reason] ?? o.dispute.reason},{' '}
            {statusLabel('dispute', o.dispute.status).label.toLowerCase()}.{' '}
            <Link href={`/disputes/${o.dispute.id}`}>Open the dispute</Link>
          </Notice>
        )}
        <div className="grid main-side">
          <div className="stack loose">
            <Card title="Items" flush>
              <ul className="mini-list">
                {o.items.map((i) => (
                  <li key={i.id}>
                    <Who
                      photo={<Thumb src={i.photoUrl} icon={Package} lg />}
                      title={
                        may('GET /admin/products/:id') ? (
                          <Link href={`/products/${i.productId}`}>{i.title}</Link>
                        ) : (
                          i.title
                        )
                      }
                      sub={[i.variant, `${i.quantity} × ${money(i.unitPricePaise)}`]
                        .filter(Boolean)
                        .join(', ')}
                    />
                    <div className="end strong num">{money(i.lineTotalPaise)}</div>
                  </li>
                ))}
              </ul>
              <div className="card-body">
                <Facts
                  money
                  items={[
                    ['Items', money(o.subtotalPaise)],
                    ['Delivery', o.deliveryFeePaise ? money(o.deliveryFeePaise) : 'Free'],
                    ['Buyer pays', money(o.totalPaise), 'total'],
                    o.commissionPaise !== null && [
                      `Our commission (${[...new Set(o.items.map((i) => percent(i.commissionBps)))].join(', ')} of the items)`,
                      money(o.commissionPaise),
                    ],
                    given > asked && ['Refunded or on its way back', money(given - asked)],
                    asked > 0 && ['Refund waiting for approval', money(asked)],
                  ]}
                />
              </div>
            </Card>
            <Card title="Payments" flush>
              {o.payments.length === 0 ? (
                <Empty icon={Receipt} title="Nobody tried to pay yet" small />
              ) : (
                <ul className="mini-list">
                  {o.payments.map((p) => (
                    <li key={p.id}>
                      <div>
                        <div className="strong num">{money(p.amountPaise)}</div>
                        <div className="muted small">
                          {when(p.createdAt)}
                          {p.providerPaymentId && (
                            <>
                              , Razorpay <code>{p.providerPaymentId}</code>
                            </>
                          )}
                        </div>
                        {p.verifiedBy && (
                          <div className="muted small">
                            Confirmed by{' '}
                            {p.verifiedBy === 'webhook' ? 'Razorpay’s message' : 'asking Razorpay'}
                          </div>
                        )}
                        {p.failureReason && <div className="error small">{p.failureReason}</div>}
                      </div>
                      <div className="end">
                        <Status kind="payment" value={p.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Refunds" flush>
              {list.length === 0 ? (
                <Empty icon={Undo2} title="No refunds" small>
                  {refundable
                    ? undefined
                    : 'Staff can refund after the order is handed over. Before that, cancelling refunds it in full.'}
                </Empty>
              ) : (
                <ul className="mini-list">
                  {list.map((r) => (
                    <RefundRow key={r.id} refund={r} onChanged={reload} />
                  ))}
                </ul>
              )}
              {refundable && o.settlement && (
                <p className="card-note">
                  This order is already in a payout to the maker, so it can&apos;t be refunded here.
                </p>
              )}
            </Card>
          </div>
          <div className="stack loose side-col">
            <Card title="Buyer">
              {o.buyer.phone ? (
                <Who
                  photo={<Avatar name={o.buyer.name} />}
                  title={
                    may('GET /admin/users/:id') ? (
                      <Link href={`/users/${o.buyer.id}`}>{o.buyer.name ?? 'No name yet'}</Link>
                    ) : (
                      (o.buyer.name ?? 'No name yet')
                    )
                  }
                  sub={o.buyer.phone}
                />
              ) : (
                <p className="muted">Your role doesn’t show who the buyer is.</p>
              )}
            </Card>
            <Card title="Maker">
              <Who
                photo={<Avatar name={o.shop.businessName} src={o.shop.photoUrl} />}
                title={<Link href={`/sellers/${o.shop.id}`}>{o.shop.businessName}</Link>}
                sub={`@${o.shop.handle}`}
              />
            </Card>
            <Card title="Delivery">
              <Facts
                items={[
                  ['How', FULFILMENT[o.fulfilmentMode] ?? o.fulfilmentMode],
                  !!slot && ['Pickup time', slot],
                  !!o.scheduledFor && ['For the day', calendarDay(o.scheduledFor, true)],
                  o.fulfilmentMode !== 'pickup' && [
                    'Address',
                    o.gift
                      ? 'Hidden: it belongs to the person receiving the gift'
                      : o.deliveryAddress,
                  ],
                  !!o.respondBy &&
                    o.status === 'placed' && ['Maker must answer by', when(o.respondBy)],
                  !!o.acceptedAt && ['Accepted', when(o.acceptedAt)],
                  !!o.completedAt && ['Handed over', when(o.completedAt)],
                ]}
              />
            </Card>
            {o.settlement && (
              <Card
                title="Payout to the maker"
                action={
                  <LinkButton size="sm" href={`/settlements/${o.settlement.batchId}`}>
                    Open
                  </LinkButton>
                }
              >
                <div className="between">
                  <span className="strong num">{money(o.settlement.netPaise)}</span>
                  <Status kind="settlement" value={o.settlement.status} />
                </div>
              </Card>
            )}
            <Card title="Timeline">
              <Timeline
                items={o.timeline.map((e, i) => ({
                  key: String(i),
                  title: statusLabel('order', e.to).label,
                  sub: [when(e.at), BY[e.by]].filter(Boolean).join(', '),
                  state: i === o.timeline.length - 1 ? 'now' : undefined,
                }))}
              />
            </Card>
          </div>
        </div>
      </div>
      {refunding && (
        <RefundForm order={o} left={left} onClose={() => setRefunding(false)} onDone={reload} />
      )}
    </>
  );
}

function RefundRow({ refund: r, onChanged }: { refund: RefundView; onChanged: () => void }) {
  const may = useMay();
  const me = useMe();
  const [open, setOpen] = useState<'approve' | 'reject' | null>(null);
  const waits = r.kind === 'staff' && r.status === 'requested';
  return (
    <li style={{ flexWrap: 'wrap' }}>
      <div>
        <div className="strong num">{money(r.amountPaise)}</div>
        <div className="muted small">
          {REFUND_KIND[r.kind]}, {when(r.createdAt)}
        </div>
        <div className="small prose">{r.reason}</div>
      </div>
      <div className="end">
        <Status kind="refund" value={r.status} />
      </div>
      {waits && may('POST /admin/refunds/:id/approve') && (
        <div className="row tight" style={{ width: '100%' }}>
          <Button size="sm" variant="primary" onClick={() => setOpen('approve')}>
            Approve
          </Button>
          <Button size="sm" variant="danger" onClick={() => setOpen('reject')}>
            Don’t approve
          </Button>
          {r.requestedById === me?.userId && (
            <span className="muted small">You asked for this refund.</span>
          )}
        </div>
      )}
      {open && (
        <ConfirmAction
          title={
            open === 'approve'
              ? `Send ${money(r.amountPaise)} back to the buyer?`
              : `Turn down this ${money(r.amountPaise)} refund?`
          }
          lead={
            open === 'approve'
              ? 'Razorpay sends the money to the buyer’s bank or UPI. It cannot be taken back.'
              : 'The buyer gets no money back from this request.'
          }
          label={open === 'approve' ? 'Approve refund' : 'Turn down refund'}
          danger={open === 'reject'}
          path={`refunds/${r.id}/${open}`}
          body={(reason) => ({ reason })}
          done={
            open === 'approve' ? 'Refund approved. It goes to Razorpay next.' : 'Refund turned down'
          }
          onClose={() => setOpen(null)}
          onDone={onChanged}
        />
      )}
    </li>
  );
}

function RefundForm(props: {
  order: AdminOrderDetail;
  left: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { order: o, left } = props;
  const me = useMe();
  const [amount, setAmount] = useState('');
  const limit = me?.role ? REFUND_LIMIT_PAISE[me.role] : null;
  return (
    <ConfirmAction<RefundView>
      title={`Refund ${o.code}`}
      lead="Razorpay sends the money back to the way the buyer paid. A sent refund cannot be taken back."
      label="Refund the buyer"
      danger
      path={`orders/${o.id}/refunds`}
      body={(reason) => {
        const paise = toPaise(amount);
        if (paise === null) return 'Enter the amount in rupees, for example 250 or 99.50.';
        if (paise > left) return `At most ${money(left)} is left to refund on this order.`;
        return { amountPaise: paise, reason };
      }}
      done={(r) =>
        r.status === 'requested'
          ? 'Refund requested. Finance or an admin must approve it.'
          : 'Refund approved. It goes to Razorpay next.'
      }
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <label className="field">
        Amount
        <span className="input-money">
          <span aria-hidden>₹</span>
          <input
            className="input"
            inputMode="decimal"
            autoFocus
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label="Amount to refund in rupees"
          />
        </span>
        <span className="hint">Up to {money(left)} can still be refunded.</span>
      </label>
      <div>
        <Button size="sm" onClick={() => setAmount(String(left / 100))}>
          Use the full {money(left)}
        </Button>
      </div>
      {limit !== null && (
        <Notice>
          You can refund up to {money(Number(limit))} on one order yourself. Above that, finance or
          an admin must approve it.
        </Notice>
      )}
    </ConfirmAction>
  );
}
