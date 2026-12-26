'use client';

import type { AdminCollectionView, FlagAdminView } from '@xatu/shared';
import { Images, Plus } from 'lucide-react';
import Link from 'next/link';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { useMay } from '@/components/staff-context';
import { useFilters, withQuery } from '@/components/ui/filters';
import {
  LinkButton,
  Notice,
  PageHeader,
  Status,
  Tabs,
  Thumb,
  Who,
} from '@/components/ui/primitives';
import { useData, useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago, plural } from '@/lib/client/format';

const TABS = [
  ['', 'All'],
  ['pending', 'Waiting for approval'],
  ['live', 'Live'],
  ['held', 'On hold'],
  ['removed', 'Removed'],
] as const;

/** Photos with several products, each marked by a dot. Staff make them and approve the makers'. */
export default function Collections() {
  const may = useMay();
  const { values: f, set } = useFilters(['status']);
  const { counts } = useCounts();
  const list = useList<AdminCollectionView>(withQuery('collections', f));
  const flags = useData<{ items: FlagAdminView[] }>(may('GET /admin/flags') ? 'flags' : null);
  const off = flags.data?.items.find((x) => x.key === 'collections')?.enabled === false;
  return (
    <>
      <PageHeader
        title="Collections"
        lead="One photo with a few products in it. Buyers tap a dot to see the product. They show on Home, on category pages and in the maker’s shop."
        actions={
          may('POST /admin/collections') && (
            <LinkButton href="/collections/new" variant="primary" icon={Plus}>
              Make a collection
            </LinkButton>
          )
        }
      />
      {off && (
        <Notice tone="warn">
          Collections are off, so buyers don’t see these yet.{' '}
          <Link href="/flags">Open the features</Link>
        </Notice>
      )}
      <Tabs
        label="State"
        value={f.status}
        onChange={(status) => set({ status })}
        tabs={TABS.map(([value, label]) => ({
          value: value as string,
          label,
          n: value === 'pending' ? counts?.collections?.waiting : undefined,
        }))}
      />
      <ListView
        {...list}
        caption="Collections"
        rowKey={(c) => c.id}
        emptyIcon={Images}
        empty={f.status ? 'No collections in this state' : 'No collections yet'}
        emptyNote="Start with a photo that shows two or more products."
        columns={[
          {
            label: 'Collection',
            cell: (c) => (
              <Who
                photo={<Thumb src={c.photo?.urls.thumb} icon={Images} />}
                href={`/collections/${c.id}`}
                title={c.titleEn}
                sub={plural(c.products.length, 'product')}
              />
            ),
          },
          { label: 'Made by', cell: (c) => c.shop?.businessName ?? 'Varor staff' },
          { label: 'Category', wide: true, cell: (c) => c.category?.slug ?? '—' },
          {
            label: 'Made',
            wide: true,
            cell: (c) => <span title={when(c.createdAt)}>{ago(c.createdAt)}</span>,
          },
          { label: 'State', cell: (c) => <Status kind="moderation" value={c.status} /> },
        ]}
      />
    </>
  );
}
