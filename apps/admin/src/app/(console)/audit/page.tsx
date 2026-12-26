'use client';

import type { AdminAuditRow, AdminStaffRow } from '@xatu/shared';
import { ScrollText, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { useMay } from '@/components/staff-context';
import { Modal } from '@/components/ui/dialog';
import {
  DateField,
  SearchField,
  SelectField,
  useFilters,
  withQuery,
} from '@/components/ui/filters';
import { Avatar, Button, Facts, PageHeader, Who } from '@/components/ui/primitives';
import { useData, useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { actionLabel, words } from '@/lib/client/labels';

const KEYS = ['action', 'actorId', 'targetId', 'from', 'to'] as const;
/** The API matches the start of the action, so one entry covers a whole group. */
const GROUPS = [
  ['', 'Every action'],
  ['seller.', 'Makers'],
  ['kyc.', 'KYC'],
  ['product.', 'Products'],
  ['reel.', 'Reels'],
  ['report.', 'Reports'],
  ['conversation.', 'Reported chats read'],
  ['refund.', 'Refunds'],
  ['dispute.', 'Disputes'],
  ['grievance.', 'Grievances'],
  ['settlement.', 'Settlements'],
  ['commission.', 'Commission'],
  ['flag.', 'Features'],
  ['kill_switch.', 'Kill switches'],
  ['festival.', 'Festivals'],
  ['staff.', 'Staff and sign-ins'],
  ['user.', 'Customer pages opened'],
  ['order.', 'Order pages opened'],
  ['eng_', 'Engineering and DevOps'],
] as const;

const page: Record<string, (id: string) => string> = {
  user: (id) => `/users/${id}`,
  seller: (id) => `/sellers/${id}`,
  seller_kyc: (id) => `/sellers/${id}`,
  product: (id) => `/products/${id}`,
  order: (id) => `/orders/${id}`,
  reel: (id) => `/reels/${id}`,
  dispute: (id) => `/disputes/${id}`,
  settlement_batch: (id) => `/settlements/${id}`,
};

/** Midnight in India at the start of a day, or of the day after it. */
const ist = (d: string, plus = 0) =>
  d ? new Date(Date.parse(`${d}T00:00:00+05:30`) + plus * 86_400_000).toISOString() : '';

/** The word staff know a thing by; the log itself keeps the technical name. */
const target = (type: string) =>
  ({ seller: 'Maker', user: 'Customer', shop_conversation: 'Chat', refund_request: 'Refund' })[
    type
  ] ?? words(type);

/** Some page views store only an id as their reason; the About column already has it. */
const said = (reason: string | null) =>
  !reason || /^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(reason) ? '—' : reason;

export default function Audit() {
  const may = useMay();
  const { values: f, set, any } = useFilters(KEYS);
  const staff = useData<{ items: AdminStaffRow[] }>(may('GET /admin/staff') ? 'staff' : null);
  const list = useList<AdminAuditRow>(
    withQuery('audit', { ...f, from: ist(f.from), to: ist(f.to, 1) }),
  );
  const [open, setOpen] = useState<AdminAuditRow | null>(null);
  return (
    <>
      <PageHeader
        title="Audit log"
        lead="Everything staff did, with their reason. Entries can’t be changed or deleted."
      />
      <div className="toolbar">
        <SelectField
          label="Action"
          value={f.action}
          onChange={(action) => set({ action })}
          options={GROUPS}
        />
        <SelectField
          label="Who"
          value={f.actorId}
          onChange={(actorId) => set({ actorId })}
          options={[
            ['', 'All staff'],
            ...(staff.data?.items ?? []).map((s) => [s.userId, s.name ?? s.phone] as const),
          ]}
        />
        <SearchField
          label="About"
          placeholder="Id of the order, shop, product…"
          value={f.targetId}
          onChange={(targetId) => set({ targetId })}
        />
        <DateField
          label="From"
          value={f.from}
          max={f.to || undefined}
          onChange={(from) => set({ from })}
        />
        <DateField
          label="To"
          value={f.to}
          min={f.from || undefined}
          onChange={(to) => set({ to })}
        />
        {any && (
          <Button
            variant="quiet"
            icon={X}
            onClick={() => set(Object.fromEntries(KEYS.map((k) => [k, ''])))}
          >
            Clear
          </Button>
        )}
      </div>
      <ListView
        {...list}
        caption="Audit log"
        rowKey={(a) => a.id}
        empty="No entries match"
        emptyIcon={ScrollText}
        columns={[
          {
            label: 'Who and what',
            cell: (a) => (
              <Who
                photo={<Avatar name={a.adminName ?? 'S'} />}
                title={actionLabel(a.action)}
                sub={a.adminName ?? 'A staff member'}
              />
            ),
          },
          { label: 'When', cell: (a) => when(a.createdAt) },
          {
            label: 'About',
            wide: true,
            cell: (a) => {
              const href = page[a.targetType]?.(a.targetId);
              return (
                <>
                  {href ? <Link href={href}>{target(a.targetType)}</Link> : target(a.targetType)}
                  <div className="muted small">
                    <code>{a.targetId.slice(0, 18)}</code>
                  </div>
                </>
              );
            },
          },
          { label: 'Reason', cell: (a) => <span className="prose">{said(a.reason)}</span> },
          {
            label: '',
            end: true,
            cell: (a) => (
              <Button size="sm" onClick={() => setOpen(a)}>
                Details
              </Button>
            ),
          },
        ]}
      />
      {open && (
        <Modal wide title={actionLabel(open.action)} onClose={() => setOpen(null)}>
          <div className="stack">
            <Facts
              items={[
                ['Who', open.adminName ?? 'A staff member'],
                ['When', when(open.createdAt)],
                ['Action', <code key="a">{open.action}</code>],
                [
                  target(open.targetType),
                  <code key="t" style={{ overflowWrap: 'anywhere' }}>
                    {open.targetId}
                  </code>,
                ],
                ['Reason', said(open.reason)],
              ]}
            />
            {(open.before !== null || open.after !== null) && (
              <div className="diff">
                {(['before', 'after'] as const).map((k) => (
                  <div key={k}>
                    <div className="small strong">{words(k)}</div>
                    <pre>{open[k] === null ? 'Nothing' : JSON.stringify(open[k], null, 2)}</pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
