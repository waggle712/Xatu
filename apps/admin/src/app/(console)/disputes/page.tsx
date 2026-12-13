'use client';

import Link from 'next/link';
import { useState } from 'react';
import { DISPUTE_STATUSES, type DisputeView } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { useMay } from '@/components/staff-context';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { rupees, when } from '@/lib/client/api';

export default function Disputes() {
  const may = useMay();
  const [status, setStatus] = useState('under_review');
  const [open, setOpen] = useState<string | null>(null);
  const [decision, setDecision] = useState<'refund' | 'no_refund'>('refund');
  const [amount, setAmount] = useState('');
  const list = useList<DisputeView>(`disputes${status ? `?status=${status}` : ''}`);
  return (
    <>
      <h1>Disputes</h1>
      <div className="row card">
        <StatusFilter
          label="Status"
          value={status}
          options={DISPUTE_STATUSES}
          onChange={setStatus}
        />
      </div>
      <ListView
        {...list}
        rowKey={(d) => d.id}
        empty="No disputes here."
        columns={[
          { label: 'Order', cell: (d) => <Link href={`/orders/${d.orderId}`}>Open order</Link> },
          { label: 'Reason', cell: (d) => d.reason.replaceAll('_', ' ') },
          { label: 'Buyer says', cell: (d) => d.description },
          {
            label: 'Maker says',
            cell: (d) =>
              d.sellerResponse ?? (
                <span className="muted">No reply yet (due {when(d.respondBy)})</span>
              ),
          },
          {
            label: 'Status',
            cell: (d) => <span className="badge">{d.status.replaceAll('_', ' ')}</span>,
          },
          {
            label: '',
            cell: (d) =>
              ['awaiting_seller', 'under_review'].includes(d.status) &&
              may('POST /admin/disputes/:id/decide') ? (
                <button onClick={() => setOpen(open === d.id ? null : d.id)}>
                  {open === d.id ? 'Close' : 'Decide'}
                </button>
              ) : d.refundPaise ? (
                rupees(d.refundPaise)
              ) : null,
          },
        ]}
        expanded={(d) =>
          open === d.id ? (
            <ActionForm
              label={decision === 'refund' ? 'Refund the buyer' : 'Close with no refund'}
              danger={decision === 'refund'}
              path={`disputes/${d.id}/decide`}
              body={(reason) => {
                if (decision === 'no_refund') return { decision, reason };
                const paise = Math.round(Number(amount) * 100);
                if (!Number.isFinite(paise) || paise <= 0) return 'Enter the refund in rupees.';
                return { decision, amountPaise: paise, reason };
              }}
              onDone={() => {
                setOpen(null);
                list.reload();
              }}
            >
              <StatusFilter
                label="Decision"
                value={decision}
                options={['refund', 'no_refund']}
                all={false}
                onChange={(v) => setDecision(v as 'refund' | 'no_refund')}
              />
              {decision === 'refund' && (
                <label>
                  Refund (₹)
                  <input
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
              )}
            </ActionForm>
          ) : null
        }
      />
    </>
  );
}
