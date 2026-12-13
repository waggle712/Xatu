'use client';

import { useState } from 'react';
import type { GrievanceView } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

export default function Grievances() {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<string | null>(null);
  const list = useList<GrievanceView>(`grievances${status ? `?status=${status}` : ''}`);
  return (
    <>
      <h1>Grievances</h1>
      <p className="muted">Acknowledge within 48 hours and resolve within 30 days.</p>
      <div className="row card">
        <StatusFilter
          label="Status"
          value={status}
          options={['open', 'acknowledged', 'resolved']}
          onChange={setStatus}
        />
      </div>
      <ListView
        {...list}
        rowKey={(g) => g.id}
        empty="No grievances here."
        columns={[
          { label: 'Ticket', cell: (g) => g.ticket },
          { label: 'Category', cell: (g) => g.category.replaceAll('_', ' ') },
          { label: 'What happened', cell: (g) => g.description },
          {
            label: 'Due',
            cell: (g) =>
              g.status === 'open'
                ? `Acknowledge by ${when(g.acknowledgeBy)}`
                : g.status === 'acknowledged'
                  ? `Resolve by ${when(g.resolveBy)}`
                  : `Resolved ${when(g.resolvedAt)}`,
          },
          {
            label: '',
            cell: (g) =>
              g.status !== 'resolved' ? (
                <button onClick={() => setOpen(open === g.id ? null : g.id)}>
                  {open === g.id ? 'Close' : 'Handle'}
                </button>
              ) : (
                <span className="badge">resolved</span>
              ),
          },
        ]}
        expanded={(g) =>
          open === g.id ? (
            <div className="row">
              {g.status === 'open' && (
                <ActionForm
                  label="Acknowledge"
                  path={`grievances/${g.id}/acknowledge`}
                  body={(reason) => ({ note: reason })}
                  onDone={() => list.reload()}
                />
              )}
              <ActionForm
                label="Resolve"
                path={`grievances/${g.id}/resolve`}
                body={(reason) =>
                  reason.length < 10
                    ? 'Write the resolution in at least 10 characters.'
                    : { resolution: reason }
                }
                onDone={() => {
                  setOpen(null);
                  list.reload();
                }}
              />
            </div>
          ) : null
        }
      />
    </>
  );
}
