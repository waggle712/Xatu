'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ReportQueueItem } from '@xatu/shared';
import { ListView } from '@/components/list-view';
import { ReportResolveForm } from '@/components/report-resolve-form';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

export default function Reports() {
  const [status, setStatus] = useState('open');
  const [open, setOpen] = useState<string | null>(null);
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
                {r.targetType === 'reel' && (
                  <>
                    <br />
                    <Link href={`/reels/${r.targetId}`}>View reel</Link>
                  </>
                )}
                {r.targetType === 'conversation' && (
                  <>
                    <br />
                    <Link href={`/reports/conversation/${r.id}`}>View conversation</Link>
                  </>
                )}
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
            <ReportResolveForm
              reportId={r.id}
              targetType={r.targetType}
              onDone={() => {
                setOpen(null);
                list.reload();
              }}
            />
          ) : null
        }
      />
    </>
  );
}
