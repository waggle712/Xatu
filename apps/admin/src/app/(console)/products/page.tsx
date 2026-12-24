'use client';

import type { AdminProductRow } from '@xatu/shared';
import { Boxes, Package } from 'lucide-react';
import { useCallback } from 'react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { SearchField, useFilters, withQuery } from '@/components/ui/filters';
import { PageHeader, Status, Tabs, Thumb, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { day, money } from '@/lib/client/format';

const TABS = [
  ['held', 'On hold'],
  ['live', 'Live'],
  ['removed', 'Removed'],
  ['pending', 'Never published'],
  ['all', 'All'],
] as const;

export default function Products() {
  const { values: f, set } = useFilters(['moderation', 'q']);
  const { counts } = useCounts();
  const n = counts?.products;
  const moderation = f.moderation || 'held';
  const list = useList<AdminProductRow>(withQuery('products', { moderation, q: f.q }));
  const search = useCallback((q: string) => set({ q }), [set]);
  return (
    <>
      <PageHeader
        title="Product moderation"
        lead="Products go live when the maker publishes them. Hold one to hide it while you check, or remove it for good."
      />
      <Tabs
        label="Moderation"
        value={moderation}
        onChange={(v) => set({ moderation: v })}
        tabs={TABS.map(([value, label]) => ({
          value: value as string,
          label,
          n: n
            ? value === 'all'
              ? Object.values(n).reduce((a, x) => a + x, 0)
              : (n[value] ?? 0)
            : undefined,
        }))}
      />
      <div className="toolbar">
        <SearchField
          label="Search"
          placeholder="Product or shop name"
          value={f.q}
          onChange={search}
        />
      </div>
      <ListView
        {...list}
        caption="Products"
        rowKey={(p) => p.id}
        emptyIcon={Boxes}
        empty={
          f.q
            ? 'No products match here'
            : moderation === 'held'
              ? 'Nothing is on hold'
              : 'No products here'
        }
        emptyNote={f.q && moderation !== 'all' ? 'Look in “All” to search every state.' : undefined}
        columns={[
          {
            label: 'Product',
            cell: (p) => (
              <Who
                photo={<Thumb src={p.photoUrl} icon={Package} lg />}
                href={`/products/${p.id}`}
                title={p.title ?? 'Untitled draft'}
                sub={p.shop.businessName}
              />
            ),
          },
          { label: 'Category', wide: true, cell: (p) => p.categoryName ?? '—' },
          {
            label: 'Price from',
            end: true,
            cell: (p) => (p.fromPaise === null ? '—' : money(p.fromPaise)),
          },
          { label: 'Added', wide: true, cell: (p) => day(p.createdAt) },
          { label: 'Listing', cell: (p) => <Status kind="product" value={p.status} /> },
          {
            label: 'Moderation',
            cell: (p) => <Status kind="moderation" value={p.moderationStatus} />,
          },
        ]}
      />
    </>
  );
}
