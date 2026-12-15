'use client';

import { useState } from 'react';
import type { ReportQueueItem } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

export default function Reports() {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<'actioned' | 'dismissed'>('actioned');
  const [hold, setHold] = useState(true);
  const list = useList<ReportQueueItem>(`reports${status ? `?status=${status}` : ''}`);
  return (
    <>
      <h1>Reports</h1>
      <div className="row card">
        <StatusFilter
          label="Status"
          value={status}
          options={['open', 'reviewing', 'actioned', 'dismissed']}
          onChange={setStatus}
        />
      </div>
      <ListView
        {...list}
        rowKey={(r) => r.id}
        empty="No reports here."
        columns={[
          {
            label: 'About',
            cell: (r) => (
              <>
                {r.targetType}
                <br />
                <code className="muted">{r.targetId}</code>
              </>
            ),
          },
          {
            label: 'Reason',
            cell: (r) => (
              <>
                {r.reason.replaceAll('_', ' ')}
                {r.details ? (
                  <>
                    <br />
                    <span className="muted">{r.details}</span>
                  </>
                ) : null}
              </>
            ),
          },
          { label: 'Open on this', cell: (r) => r.openOnTarget },
          { label: 'Sent', cell: (r) => when(r.createdAt) },
          {
            label: '',
            cell: (r) =>
              ['open', 'reviewing'].includes(r.status) ? (
                <button onClick={() => setOpen(open === r.id ? null : r.id)}>
                  {open === r.id ? 'Close' : 'Resolve'}
                </button>
              ) : (
                <span className="badge">{r.status}</span>
              ),
          },
        ]}
        expanded={(r) =>
          open === r.id ? (
            <ActionForm
              label="Resolve report"
              path={`reports/${r.id}/resolve`}
              body={(reason) => ({
                status: outcome,
                resolution: reason,
                holdContent:
                  outcome === 'actioned' && ['product', 'review'].includes(r.targetType) && hold,
              })}
              onDone={() => {
                setOpen(null);
                list.reload();
              }}
            >
              <StatusFilter
                label="Outcome"
                value={outcome}
                options={['actioned', 'dismissed']}
                all={false}
                onChange={(v) => setOutcome(v as 'actioned' | 'dismissed')}
              />
              {outcome === 'actioned' && ['product', 'review'].includes(r.targetType) && (
                <label style={{ flexDirection: 'row', alignItems: 'center', minHeight: '3rem' }}>
                  <input
                    type="checkbox"
                    checked={hold}
                    onChange={(e) => setHold(e.target.checked)}
                    style={{ minHeight: 'auto', width: '1.5rem', height: '1.5rem' }}
                  />
                  Hide the {r.targetType} from buyers
                </label>
              )}
            </ActionForm>
          ) : null
        }
      />
    </>
  );
}
