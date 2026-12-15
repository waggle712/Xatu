'use client';

import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { rupees, when } from '@/lib/client/api';

interface Batch {
  id: string;
  sellerId: string;
  businessDay: string;
  status: string;
  grossPaise: number;
  commissionPaise: number;
  netPaise: number;
  paidAt: string | null;
  paymentReference: string | null;
}

export default function Settlements() {
  const [status, setStatus] = useState('pending_approval');
  const list = useList<Batch>(`settlements${status ? `?status=${status}` : ''}`);
  return (
    <>
      <h1>Settlements</h1>
      <p className="muted">
        Approving, exporting and marking batches paid stays in the finance command-line tool
        (audited). Makers with payouts on hold are not batched.
      </p>
      <div className="row card">
        <StatusFilter
          label="Status"
          value={status}
          options={['pending_approval', 'approved', 'exported', 'paid', 'cancelled']}
          onChange={setStatus}
        />
      </div>
      <ListView
        {...list}
        rowKey={(b) => b.id}
        empty="No batches here."
        columns={[
          { label: 'Day', cell: (b) => b.businessDay.slice(0, 10) },
          { label: 'Maker', cell: (b) => <code>{b.sellerId.slice(0, 8)}</code> },
          { label: 'Gross', cell: (b) => rupees(b.grossPaise) },
          { label: 'Commission', cell: (b) => rupees(b.commissionPaise) },
          { label: 'Net to maker', cell: (b) => <strong>{rupees(b.netPaise)}</strong> },
          {
            label: 'Status',
            cell: (b) => <span className="badge">{b.status.replace('_', ' ')}</span>,
          },
          {
            label: 'Paid',
            cell: (b) => (b.paidAt ? `${when(b.paidAt)} · ${b.paymentReference}` : '—'),
          },
        ]}
      />
    </>
  );
}
