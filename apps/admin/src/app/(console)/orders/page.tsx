'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ORDER_STATUSES } from '@xatu/shared';
import { ListView } from '@/components/list-view';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { rupees, when } from '@/lib/client/api';

interface OrderRow {
  id: string;
  code: string;
  status: string;
  totalPaise: number;
  fulfilmentMode: string;
  createdAt: string;
}

export default function Orders() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (search) params.set('q', search);
  const list = useList<OrderRow>(`orders${params.size ? `?${params}` : ''}`);
  return (
    <>
      <h1>Orders and refunds</h1>
      <form
        className="row card"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <StatusFilter label="Status" value={status} options={ORDER_STATUSES} onChange={setStatus} />
        <label>
          Order code or id
          <input value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="primary">Search</button>
      </form>
      <ListView
        {...list}
        rowKey={(o) => o.id}
        empty="No orders match."
        columns={[
          { label: 'Order', cell: (o) => <Link href={`/orders/${o.id}`}>{o.code}</Link> },
          {
            label: 'Status',
            cell: (o) => <span className="badge">{o.status.replaceAll('_', ' ')}</span>,
          },
          { label: 'Total', cell: (o) => rupees(o.totalPaise) },
          { label: 'How', cell: (o) => o.fulfilmentMode.replace('_', ' ') },
          { label: 'Placed', cell: (o) => when(o.createdAt) },
        ]}
      />
    </>
  );
}
