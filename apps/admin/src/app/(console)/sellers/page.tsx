'use client';

import type { AdminSellerRow } from '@xatu/shared';
import { Store } from 'lucide-react';
import { useCallback } from 'react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { SearchField, useFilters, withQuery } from '@/components/ui/filters';
import { Avatar, Badge, PageHeader, Status, Tabs, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { count, day } from '@/lib/client/format';
import { statusLabel } from '@/lib/client/labels';

const STATUSES = ['active', 'kyc_pending', 'draft', 'paused', 'suspended', 'closed'] as const;

export default function Makers() {
  const { values: f, set } = useFilters(['q', 'status']);
  const { counts } = useCounts();
  const list = useList<AdminSellerRow>(withQuery('sellers', f));
  const search = useCallback((q: string) => set({ q }), [set]);
  const all = counts && Object.values(counts.sellers).reduce((a, n) => a + n, 0);
  return (
    <>
      <PageHeader
        title="Makers"
        lead="Every shop. Open one to see its products and orders, or to suspend it or hold its payouts."
      />
      <Tabs
        label="Shop status"
        value={f.status}
        onChange={(status) => set({ status })}
        tabs={[
          { value: '', label: 'All', n: all ?? undefined },
          ...STATUSES.map((s) => ({
            value: s as string,
            label: statusLabel('seller', s).label,
            n: counts ? (counts.sellers[s] ?? 0) : undefined,
          })),
        ]}
      />
      <div className="toolbar">
        <SearchField
          label="Search"
          placeholder="Shop name, handle or area"
          value={f.q}
          onChange={search}
        />
      </div>
      <ListView
        {...list}
        caption="Makers"
        rowKey={(s) => s.id}
        empty="No shops match"
        emptyIcon={Store}
        columns={[
          {
            label: 'Shop',
            cell: (s) => (
              <Who
                photo={<Avatar name={s.businessName} src={s.photoUrl} />}
                href={`/sellers/${s.id}`}
                title={s.businessName}
                sub={[`@${s.handle}`, s.ownerName].filter(Boolean).join(', ')}
              />
            ),
          },
          {
            label: 'Area',
            wide: true,
            cell: (s) => [s.areaName, s.city].filter(Boolean).join(', ') || '—',
          },
          { label: 'Products', end: true, cell: (s) => count(s.productCount) },
          { label: 'Paid orders', end: true, cell: (s) => count(s.orderCount) },
          {
            label: 'Verification',
            cell: (s) => <Status kind="verification" value={s.verificationStatus} />,
          },
          { label: 'Joined', wide: true, cell: (s) => day(s.createdAt) },
          {
            label: 'Status',
            cell: (s) => (
              <span className="row tight">
                <Status kind="seller" value={s.status} />
                {s.payoutsHeldAt && <Badge tone="bad">Payouts held</Badge>}
              </span>
            ),
          },
        ]}
      />
    </>
  );
}
