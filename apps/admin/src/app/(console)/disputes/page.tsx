'use client';

import type { AdminDisputeView } from '@xatu/shared';
import { Scale } from 'lucide-react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { useFilters, withQuery } from '@/components/ui/filters';
import { Avatar, Badge, PageHeader, Status, Tabs, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { ago, money } from '@/lib/client/format';
import { DISPUTE_REASON, statusLabel } from '@/lib/client/labels';

const STATES = [
  'under_review',
  'awaiting_seller',
  'resolved_refund',
  'resolved_no_refund',
  'withdrawn',
] as const;

export default function Disputes() {
  const { values: f, set } = useFilters(['status']);
  const { counts } = useCounts();
  const n = counts?.disputes;
  const list = useList<AdminDisputeView>(withQuery('disputes', f));
  const open = !f.status || f.status === 'under_review' || f.status === 'awaiting_seller';
  return (
    <>
      <PageHeader
        title="Disputes"
        lead="A buyer says something is wrong with an order. The maker answers first; then staff decide."
      />
      <Tabs
        label="State"
        value={f.status}
        onChange={(status) => set({ status })}
        tabs={[
          {
            value: '',
            label: 'All open',
            n: n ? (n.under_review ?? 0) + (n.awaiting_seller ?? 0) : undefined,
          },
          ...STATES.map((s) => ({
            value: s as string,
            label: statusLabel('dispute', s).label,
            n: n ? (n[s] ?? 0) : undefined,
          })),
        ]}
      />
      <ListView
        {...list}
        caption="Disputes"
        rowKey={(d) => d.id}
        empty={open ? 'No open disputes here' : 'No disputes here'}
        emptyIcon={Scale}
        columns={[
          {
            label: 'Dispute',
            cell: (d) => (
              <Who
                photo={<Avatar name={d.maker.businessName} src={d.maker.photoUrl} />}
                href={`/disputes/${d.id}`}
                title={DISPUTE_REASON[d.reason] ?? d.reason}
                sub={`${d.order.code}, ${d.maker.businessName}`}
              />
            ),
          },
          {
            label: 'Buyer',
            wide: true,
            cell: (d) => d.buyer.name ?? <span className="muted">No name</span>,
          },
          { label: 'Opened', cell: (d) => ago(d.createdAt) },
          {
            label: 'Maker’s answer',
            wide: true,
            cell: (d) =>
              d.sellerRespondedAt ? (
                `Answered ${ago(d.sellerRespondedAt)}`
              ) : d.status !== 'awaiting_seller' ? (
                'No answer'
              ) : new Date(d.respondBy).getTime() < Date.now() ? (
                <Badge tone="bad">Late</Badge>
              ) : (
                `Due ${ago(d.respondBy)}`
              ),
          },
          { label: 'State', cell: (d) => <Status kind="dispute" value={d.status} /> },
          {
            label: 'Order total',
            end: true,
            cell: (d) => (
              <>
                {money(d.order.totalPaise)}
                {d.refundPaise ? (
                  <div className="muted small">{money(d.refundPaise)} refunded</div>
                ) : null}
              </>
            ),
          },
        ]}
      />
    </>
  );
}
