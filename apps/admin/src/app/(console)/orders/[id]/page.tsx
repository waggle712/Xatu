'use client';

import { use, useCallback, useEffect, useState } from 'react';
import type { RefundView } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { useMay } from '@/components/staff-context';
import { apiGet, rupees, when } from '@/lib/client/api';

interface OrderDetail {
  id: string;
  code: string;
  status: string;
  totalPaise: number;
  subtotalPaise: number;
  deliveryFeePaise: number;
  createdAt: string;
  completedAt: string | null;
  items: {
    id: string;
    title: string;
    variant: string | null;
    quantity: number;
    lineTotalPaise: number;
  }[];
  timeline: { from: string | null; to: string; at: string }[];
  payments: {
    id: string;
    status: string;
    amountPaise: number;
    providerPaymentId: string | null;
    failureReason: string | null;
  }[];
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [refunds, setRefunds] = useState<RefundView[]>([]);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [o, r] = await Promise.all([
        apiGet<OrderDetail>(`orders/${id}`),
        apiGet<{ items: RefundView[] }>(`orders/${id}/refunds`),
      ]);
      setOrder(o);
      setRefunds(r.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <div role="alert">
        <p className="error">{error}</p>
        <button onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  if (!order) return <p className="muted">Loading…</p>;

  const refundable = ['completed', 'partially_refunded'].includes(order.status);
  return (
    <>
      <h1>Order {order.code}</h1>
      <div className="card stack">
        <p>
          <span className="badge">{order.status.replaceAll('_', ' ')}</span> · placed{' '}
          {when(order.createdAt)}
          {order.completedAt && <> · handed over {when(order.completedAt)}</>}
        </p>
        <ul>
          {order.items.map((i) => (
            <li key={i.id}>
              {i.quantity} × {i.title}
              {i.variant ? ` (${i.variant})` : ''} — {rupees(i.lineTotalPaise)}
            </li>
          ))}
        </ul>
        <p>
          Items {rupees(order.subtotalPaise)} + delivery {rupees(order.deliveryFeePaise)} ={' '}
          <strong>{rupees(order.totalPaise)}</strong>
        </p>
      </div>

      <h2>Payments</h2>
      <div className="card">
        {order.payments.length === 0 ? (
          <p className="muted">No payments.</p>
        ) : (
          <ul>
            {order.payments.map((p) => (
              <li key={p.id}>
                {rupees(p.amountPaise)} · {p.status.replaceAll('_', ' ')}
                {p.providerPaymentId ? ` · ${p.providerPaymentId}` : ''}
                {p.failureReason ? ` · ${p.failureReason}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      <h2>Refunds</h2>
      <div className="card stack">
        {refunds.length === 0 ? (
          <p className="muted">No refunds.</p>
        ) : (
          refunds.map((r) => (
            <div key={r.id} className="stack">
              <p>
                {rupees(r.amountPaise)} · <span className="badge">{r.status}</span> · {r.reason} ·{' '}
                {when(r.createdAt)}
              </p>
              {r.kind === 'staff' &&
                r.status === 'requested' &&
                may('POST /admin/refunds/:id/approve') && (
                  <div className="row">
                    <ActionForm
                      label="Approve refund"
                      path={`refunds/${r.id}/approve`}
                      body={(reason) => ({ reason })}
                      onDone={() => void load()}
                    />
                    <ActionForm
                      label="Reject refund"
                      danger
                      path={`refunds/${r.id}/reject`}
                      body={(reason) => ({ reason })}
                      onDone={() => void load()}
                    />
                  </div>
                )}
            </div>
          ))
        )}
        {refundable && may('POST /admin/orders/:id/refunds') && (
          <ActionForm
            label="Refund"
            danger
            path={`orders/${order.id}/refunds`}
            body={(reason) => {
              const paise = Math.round(Number(amount) * 100);
              if (!Number.isFinite(paise) || paise <= 0) return 'Enter the amount in rupees.';
              return { amountPaise: paise, reason };
            }}
            onDone={() => {
              setAmount('');
              void load();
            }}
          >
            <label>
              Amount to refund (₹)
              <input
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <p className="muted">
              Above your limit, the refund waits for finance or an admin to approve.
            </p>
          </ActionForm>
        )}
      </div>

      <h2>Timeline</h2>
      <div className="card">
        <ol>
          {order.timeline.map((e, i) => (
            <li key={i}>
              {e.to.replaceAll('_', ' ')} · {when(e.at)}
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
