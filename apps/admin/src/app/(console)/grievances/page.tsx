'use client';

import type { AdminGrievanceView } from '@xatu/shared';
import { CircleCheck, Hand, MessageSquareWarning } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useCounts } from '@/components/shell/counts';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField, useFilters, withQuery } from '@/components/ui/filters';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Facts,
  Loading,
  Notice,
  PageHeader,
  Status,
  Tabs,
  Timeline,
} from '@/components/ui/primitives';
import { DETAIL_ID, showDetail } from '@/components/ui/show-detail';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago } from '@/lib/client/format';
import { GRIEVANCE_CATEGORY } from '@/lib/client/labels';

/** The law's deadline that counts now: acknowledge first, then resolve. */
const due = (g: AdminGrievanceView) =>
  g.status === 'open' ? g.acknowledgeBy : g.status === 'acknowledged' ? g.resolveBy : null;
const late = (g: AdminGrievanceView) => {
  const d = due(g);
  return d !== null && new Date(d).getTime() < Date.now();
};

export default function Grievances() {
  const { values: f, set } = useFilters(['status', 'category', 'ticket']);
  const { counts, refresh } = useCounts();
  const n = counts?.grievances;
  const list = useList<AdminGrievanceView>(withQuery('grievances', { status: f.status }));
  const items = list.items.filter((g) => !f.category || g.category === f.category);
  const asked = f.ticket ? items.find((g) => g.ticket === f.ticket) : undefined;
  const picked = asked ?? items[0];
  const missing = !!f.ticket && !asked && list.state === 'ready';
  return (
    <>
      <PageHeader
        title="Grievances"
        lead="Formal complaints. Acknowledge within 48 hours and resolve within 30 days: these are legal deadlines."
      />
      <Tabs
        label="State"
        value={f.status}
        onChange={(status) => set({ status, ticket: '' })}
        tabs={[
          {
            value: '',
            label: 'All open',
            n: n ? (n.open ?? 0) + (n.acknowledged ?? 0) : undefined,
          },
          { value: 'open', label: 'New', n: n ? (n.open ?? 0) : undefined },
          {
            value: 'acknowledged',
            label: 'Acknowledged',
            n: n ? (n.acknowledged ?? 0) : undefined,
          },
          { value: 'resolved', label: 'Resolved', n: n ? (n.resolved ?? 0) : undefined },
        ]}
      />
      <div className="toolbar">
        <SelectField
          label="Category"
          value={f.category}
          onChange={(category) => set({ category, ticket: '' })}
          options={[['', 'Every category'], ...Object.entries(GRIEVANCE_CATEGORY)]}
        />
      </div>
      {missing && (
        <div style={{ marginBottom: '1rem' }}>
          <Notice>{f.ticket} is not in this list. Look under another state.</Notice>
        </div>
      )}
      {list.state === 'error' && list.items.length === 0 ? (
        <div className="card">
          <ErrorState message={list.error} retry={list.reload} />
        </div>
      ) : list.state === 'loading' && list.items.length === 0 ? (
        <div className="card">
          <Loading />
        </div>
      ) : !picked ? (
        <div className="card">
          <Empty
            icon={MessageSquareWarning}
            title={f.status || f.category ? 'No grievances here' : 'No open grievances'}
          />
        </div>
      ) : (
        <div className="workspace">
          <div className="card queue" role="group" aria-label="Grievances">
            {items.map((g) => (
              <button
                key={g.id}
                type="button"
                className="queue-item"
                aria-current={g.id === picked.id}
                onClick={() => {
                  set({ ticket: g.ticket });
                  showDetail();
                }}
              >
                <span className="grow">
                  <span className="strong">{g.ticket}</span>
                  <span className="muted small clip" style={{ display: 'block' }}>
                    {GRIEVANCE_CATEGORY[g.category]}, {g.person.name ?? 'no name'}
                  </span>
                </span>
                {late(g) ? (
                  <Badge tone="bad">Late</Badge>
                ) : (
                  <Status kind="grievance" value={g.status} />
                )}
              </button>
            ))}
          </div>
          <div className="detail" id={DETAIL_ID}>
            <Case
              key={picked.id}
              g={picked}
              onChanged={() => {
                list.reload();
                refresh();
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Case({ g, onChanged }: { g: AdminGrievanceView; onChanged: () => void }) {
  const may = useMay();
  const [open, setOpen] = useState<'acknowledge' | 'resolve' | null>(null);
  const isLate = late(g);
  return (
    <div className="stack loose">
      {isLate && (
        <Notice tone="bad">
          This is past its legal deadline ({when(due(g))}). Handle it first.
        </Notice>
      )}
      <Card
        title={g.ticket}
        note={`${GRIEVANCE_CATEGORY[g.category]}, sent ${when(g.createdAt)}`}
        action={<Status kind="grievance" value={g.status} />}
      >
        <div className="stack">
          <p className="quote prose">{g.description}</p>
          <Facts
            items={[
              [
                'From',
                <span key="p" className="row tight">
                  <Avatar name={g.person.name} />
                  <span>
                    {may('GET /admin/users/:id') ? (
                      <Link href={`/users/${g.person.id}`}>{g.person.name ?? 'No name yet'}</Link>
                    ) : (
                      (g.person.name ?? 'No name yet')
                    )}
                    <span className="muted small" style={{ display: 'block' }}>
                      {g.person.phone}
                    </span>
                  </span>
                </span>,
              ],
              [
                'Order',
                g.order ? (
                  <Link key="o" href={`/orders/${g.order.id}`}>
                    {g.order.code}
                  </Link>
                ) : (
                  'Not about one order'
                ),
              ],
              ['Handled by', g.handledByName ?? 'No one yet'],
            ]}
          />
          {g.status !== 'resolved' && (
            <div className="row">
              {g.status === 'open' && may('POST /admin/grievances/:id/acknowledge') && (
                <Button variant="primary" icon={Hand} onClick={() => setOpen('acknowledge')}>
                  Acknowledge
                </Button>
              )}
              {may('POST /admin/grievances/:id/resolve') && (
                <Button
                  variant={g.status === 'open' ? 'default' : 'primary'}
                  icon={CircleCheck}
                  onClick={() => setOpen('resolve')}
                >
                  Resolve
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>
      {g.resolution && (
        <Card title="Resolution">
          <p className="prose">{g.resolution}</p>
        </Card>
      )}
      <Card title="Timeline">
        <Timeline
          items={[
            { key: 'sent', title: 'Complaint sent', sub: when(g.createdAt) },
            g.acknowledgedAt
              ? { key: 'ack', title: 'Acknowledged', sub: when(g.acknowledgedAt) }
              : {
                  key: 'ack',
                  title: 'Acknowledge',
                  sub:
                    g.status === 'open'
                      ? `Due ${ago(g.acknowledgeBy)}, ${when(g.acknowledgeBy)}`
                      : 'Skipped: it was resolved at once',
                  state: g.status === 'open' ? 'now' : undefined,
                },
            g.resolvedAt
              ? { key: 'done', title: 'Resolved', sub: when(g.resolvedAt) }
              : {
                  key: 'done',
                  title: 'Resolve',
                  sub: `Due ${ago(g.resolveBy)}, ${when(g.resolveBy)}`,
                  state: g.status === 'acknowledged' ? 'now' : 'todo',
                },
          ]}
        />
      </Card>
      {open === 'acknowledge' && (
        <ConfirmAction
          title={`Acknowledge ${g.ticket}?`}
          lead="The person sees in the app that you received the complaint and are working on it."
          label="Acknowledge"
          path={`grievances/${g.id}/acknowledge`}
          reasonLabel="Note"
          body={(note) => ({ note })}
          done={`${g.ticket} acknowledged`}
          onClose={() => setOpen(null)}
          onDone={onChanged}
        />
      )}
      {open === 'resolve' && (
        <ConfirmAction
          title={`Resolve ${g.ticket}?`}
          lead="Write what was done. The person who complained reads this."
          label="Resolve"
          minReason={10}
          path={`grievances/${g.id}/resolve`}
          reasonLabel="Resolution"
          reasonHint="Shown to the person and kept in the audit log."
          body={(resolution) => ({ resolution })}
          done={`${g.ticket} resolved`}
          onClose={() => setOpen(null)}
          onDone={onChanged}
        />
      )}
    </div>
  );
}
