'use client';

import type { AdminSettlementDetail } from '@xatu/shared';
import Link from 'next/link';
import { use } from 'react';
import { ListView } from '@/components/list-view';
import { useCrumb } from '@/components/shell/topbar';
import {
  Avatar,
  Card,
  ErrorState,
  Facts,
  Loading,
  Notice,
  PageHeader,
  Status,
  Timeline,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { calendarDay, money, plural } from '@/lib/client/format';

const minus = (paise: number) => (paise ? `− ${money(paise)}` : money(0));

export default function Settlement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: b, error, reload } = useData<AdminSettlementDetail>(`settlements/${id}`);
  useCrumb(b && `${b.shop.businessName}, ${calendarDay(b.businessDay)}`);
  if (error || !b) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const step = (key: string, title: string, at: string | null, isNow: boolean, sub?: string) =>
    ({
      key,
      title,
      sub: at ? `${when(at)}${sub ? `, ${sub}` : ''}` : undefined,
      state: at ? undefined : isNow ? 'now' : 'todo',
    }) as const;
  return (
    <>
      <PageHeader
        title={money(b.netPaise)}
        lead={`Payout to ${b.shop.businessName} for ${calendarDay(b.businessDay, true)}`}
        badges={<Status kind="settlement" value={b.status} />}
      />
      <div className="stack loose">
        {b.status === 'cancelled' && (
          <Notice tone="warn">
            This payout was cancelled. Nothing was paid with it, and its orders go into a later
            payout.
          </Notice>
        )}
        <div className="grid main-side">
          <Card title="How it adds up">
            <Facts
              money
              items={[
                [plural(b.lines.length, 'order'), money(b.grossPaise)],
                ['Our commission', minus(b.commissionPaise)],
                ['GST on the commission', minus(b.commissionGstPaise)],
                ['TCS (tax collected at source)', minus(b.tcsPaise)],
                ['TDS (tax deducted at source)', minus(b.tdsPaise)],
                ['Paid to the maker', money(b.netPaise), 'total'],
              ]}
            />
          </Card>
          <div className="stack loose side-col">
            <Card title="Maker">
              <Who
                photo={<Avatar name={b.shop.businessName} src={b.shop.photoUrl} />}
                title={<Link href={`/sellers/${b.sellerId}`}>{b.shop.businessName}</Link>}
                sub={`@${b.shop.handle}`}
              />
            </Card>
            {b.status !== 'cancelled' && (
              <Card title="Progress">
                <Timeline
                  items={[
                    step(
                      'approved',
                      b.approvedAt ? 'Approved' : 'Approve',
                      b.approvedAt,
                      b.status === 'pending_approval',
                      b.approvedByName ? `by ${b.approvedByName}` : undefined,
                    ),
                    step(
                      'exported',
                      b.exportedAt ? 'Sent to bank' : 'Send to bank',
                      b.exportedAt,
                      b.status === 'approved',
                    ),
                    step(
                      'paid',
                      'Paid',
                      b.paidAt,
                      b.status === 'exported',
                      b.paymentReference ? `reference ${b.paymentReference}` : undefined,
                    ),
                  ]}
                />
              </Card>
            )}
          </div>
        </div>
        <Card title="Orders in this payout" flush>
          <ListView
            bare
            items={b.lines}
            state="ready"
            error=""
            reload={reload}
            more={null}
            caption="Orders in this payout"
            rowKey={(l) => l.orderId}
            empty="No orders"
            columns={[
              {
                label: 'Order',
                cell: (l) => (
                  <Link className="row-link strong" href={`/orders/${l.orderId}`}>
                    {l.orderCode || l.orderId.slice(0, 8)}
                  </Link>
                ),
              },
              { label: 'Items', end: true, wide: true, cell: (l) => money(l.itemsPaise) },
              { label: 'Delivery', end: true, wide: true, cell: (l) => money(l.deliveryPaise) },
              { label: 'Commission', end: true, cell: (l) => minus(l.commissionPaise) },
              {
                label: 'Taxes',
                end: true,
                cell: (l) => minus(l.commissionGstPaise + l.tcsPaise + l.tdsPaise),
              },
              {
                label: 'To the maker',
                end: true,
                cell: (l) => <strong>{money(l.netPaise)}</strong>,
              },
            ]}
          />
        </Card>
      </div>
    </>
  );
}
