'use client';

import type { AdminSettlementRow } from '@xatu/shared';
import { Wallet } from 'lucide-react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { useFilters, withQuery } from '@/components/ui/filters';
import { Avatar, Kpi, Notice, PageHeader, Status, Tabs, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { calendarDay, day, money, plural } from '@/lib/client/format';
import { statusLabel } from '@/lib/client/labels';

const STATES = ['pending_approval', 'approved', 'exported', 'paid', 'cancelled'] as const;

export default function Settlements() {
  const { values: f, set } = useFilters(['status']);
  const { counts } = useCounts();
  const s = counts?.settlements;
  const list = useList<AdminSettlementRow>(withQuery('settlements', f));
  const total = (keys: readonly string[]) =>
    keys.reduce(
      (a, k) => ({
        count: a.count + (s?.[k]?.count ?? 0),
        paise: a.paise + (s?.[k]?.netPaise ?? 0),
      }),
      { count: 0, paise: 0 },
    );
  const payable = total(['pending_approval', 'approved', 'exported']);
  const card = (k: (typeof STATES)[number]) => ({
    label: statusLabel('settlement', k).label,
    value: money(total([k]).paise),
    note: plural(total([k]).count, 'payout'),
    href: `/settlements?status=${k}`,
  });
  return (
    <>
      <PageHeader
        title="Settlements"
        lead="What each maker earned in a day, after commission and taxes. A maker on payout hold gets no new payout."
      />
      <div className="stack loose">
        {s && (
          <div className="kpis">
            <Kpi
              icon={Wallet}
              label="Still to pay"
              value={money(payable.paise)}
              note={plural(payable.count, 'payout')}
            />
            <Kpi {...card('pending_approval')} alert={!!s.pending_approval?.count} />
            <Kpi {...card('approved')} />
            <Kpi {...card('exported')} />
            <Kpi {...card('paid')} />
          </div>
        )}
        <Notice>
          Payouts are approved, sent to the bank and marked paid with the finance command-line tool.
          Every step there is in the audit log. A payout the bank refuses is not marked paid, so it
          stays under “Sent to bank”.
        </Notice>
        <div>
          <Tabs
            label="State"
            value={f.status}
            onChange={(status) => set({ status })}
            tabs={[
              { value: '', label: 'All', n: s ? total(STATES).count : undefined },
              ...STATES.map((k) => ({
                value: k as string,
                label: statusLabel('settlement', k).label,
                n: s ? total([k]).count : undefined,
              })),
            ]}
          />
          <ListView
            {...list}
            caption="Payouts"
            rowKey={(b) => b.id}
            empty={f.status ? 'No payouts in this state' : 'No payouts yet'}
            emptyIcon={Wallet}
            emptyNote="A payout is made for a maker on the day after their orders become payable."
            columns={[
              {
                label: 'Maker',
                cell: (b) => (
                  <Who
                    photo={<Avatar name={b.shop.businessName} src={b.shop.photoUrl} />}
                    href={`/settlements/${b.id}`}
                    title={b.shop.businessName || 'Unknown shop'}
                    sub={calendarDay(b.businessDay, true)}
                  />
                ),
              },
              { label: 'Orders came to', end: true, wide: true, cell: (b) => money(b.grossPaise) },
              { label: 'Commission', end: true, wide: true, cell: (b) => money(b.commissionPaise) },
              {
                label: 'To the maker',
                end: true,
                cell: (b) => <strong>{money(b.netPaise)}</strong>,
              },
              { label: 'State', cell: (b) => <Status kind="settlement" value={b.status} /> },
              {
                label: 'Paid',
                cell: (b) =>
                  b.paidAt ? (
                    <>
                      {day(b.paidAt)}
                      <div className="muted small">{b.paymentReference}</div>
                    </>
                  ) : (
                    <span className="muted">Not yet</span>
                  ),
              },
            ]}
          />
        </div>
      </div>
    </>
  );
}
