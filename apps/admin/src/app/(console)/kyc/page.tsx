'use client';

import { useState } from 'react';
import { KYC_STATUSES, type KycQueueItem } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

export default function Kyc() {
  const [status, setStatus] = useState('submitted');
  const [open, setOpen] = useState<string | null>(null);
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const list = useList<KycQueueItem>(`kyc${status ? `?status=${status}` : ''}`);
  return (
    <>
      <h1>KYC queue</h1>
      <div className="row card">
        <StatusFilter label="Status" value={status} options={KYC_STATUSES} onChange={setStatus} />
      </div>
      <ListView
        {...list}
        rowKey={(k) => k.sellerId}
        empty="Nothing waiting."
        columns={[
          {
            label: 'Shop',
            cell: (k) => (
              <>
                {k.shop.businessName}
                <br />
                <span className="muted">@{k.shop.handle}</span>
              </>
            ),
          },
          { label: 'Legal name', cell: (k) => k.legalName ?? '—' },
          {
            label: 'PAN',
            cell: (k) =>
              k.panLast4 ? `••••${k.panLast4} ${k.panVerified ? '(checked)' : ''}` : '—',
          },
          {
            label: 'Bank',
            cell: (k) => (k.bankLast4 ? `••••${k.bankLast4} · ${k.bankIfsc}` : '—'),
          },
          {
            label: 'FSSAI',
            cell: (k) => (k.fssaiRequired ? (k.fssaiNumber ?? 'missing') : 'not needed'),
          },
          { label: 'Sent', cell: (k) => when(k.submittedAt) },
          { label: 'Status', cell: (k) => <span className="badge">{k.status}</span> },
          {
            label: '',
            cell: (k) =>
              ['submitted', 'in_review'].includes(k.status) ? (
                <button onClick={() => setOpen(open === k.sellerId ? null : k.sellerId)}>
                  {open === k.sellerId ? 'Close' : 'Decide'}
                </button>
              ) : null,
          },
        ]}
        expanded={(k) =>
          open === k.sellerId ? (
            <ActionForm
              label={decision === 'approve' ? 'Approve KYC' : 'Send back'}
              danger={decision === 'reject'}
              path={`kyc/${k.sellerId}/decide`}
              body={(reason) =>
                decision === 'approve' ? { decision, note: reason } : { decision, reason }
              }
              onDone={() => {
                setOpen(null);
                list.reload();
              }}
            >
              <StatusFilter
                label="Decision"
                value={decision}
                options={['approve', 'reject']}
                all={false}
                onChange={(v) => setDecision(v as 'approve' | 'reject')}
              />
              {decision === 'approve' ? (
                <p className="muted">
                  Approving also opens the shop if it is still waiting for review.
                </p>
              ) : null}
            </ActionForm>
          ) : null
        }
      />
    </>
  );
}
