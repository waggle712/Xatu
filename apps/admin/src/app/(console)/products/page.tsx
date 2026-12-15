'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { useMay } from '@/components/staff-context';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

interface ProductRow {
  id: string;
  title: string | null;
  sellerId: string;
  status: string;
  moderationStatus: string;
  updatedAt: string;
}
const MODERATION = ['held', 'pending', 'live', 'removed'] as const;

export default function Products() {
  const may = useMay();
  const [moderation, setModeration] = useState('held');
  const [open, setOpen] = useState<string | null>(null);
  const [to, setTo] = useState('live');
  const list = useList<ProductRow>(`products?moderation=${moderation}`);
  return (
    <>
      <h1>Product moderation</h1>
      <div className="row card">
        <StatusFilter
          label="Moderation"
          value={moderation}
          options={MODERATION}
          all={false}
          onChange={setModeration}
        />
      </div>
      <ListView
        {...list}
        rowKey={(p) => p.id}
        empty="No products here."
        columns={[
          {
            label: 'Product',
            cell: (p) => p.title ?? <span className="muted">Untitled draft</span>,
          },
          { label: 'Listing', cell: (p) => p.status },
          { label: 'Moderation', cell: (p) => <span className="badge">{p.moderationStatus}</span> },
          { label: 'Updated', cell: (p) => when(p.updatedAt) },
          {
            label: '',
            cell: (p) =>
              may('POST /admin/products/:id/moderate') ? (
                <button onClick={() => setOpen(open === p.id ? null : p.id)}>
                  {open === p.id ? 'Close' : 'Change'}
                </button>
              ) : null,
          },
        ]}
        expanded={(p) =>
          open === p.id ? (
            <ActionForm
              label="Save"
              danger={to !== 'live'}
              path={`products/${p.id}/moderate`}
              body={(reason) =>
                to === p.moderationStatus ? `It is already ${to}.` : { status: to, reason }
              }
              onDone={() => {
                setOpen(null);
                list.reload();
              }}
            >
              <StatusFilter
                label="Set to"
                value={to}
                options={['live', 'held', 'removed']}
                all={false}
                onChange={setTo}
              />
            </ActionForm>
          ) : null
        }
      />
    </>
  );
}
