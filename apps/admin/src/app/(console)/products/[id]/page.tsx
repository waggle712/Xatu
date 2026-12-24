'use client';

import type { AdminProductDetail } from '@xatu/shared';
import { Ban, CircleCheck, EyeOff, ImageOff } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  Avatar,
  Button,
  Card,
  Empty,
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
import { count, money, plural } from '@/lib/client/format';
import { actionLabel, FULFILMENT } from '@/lib/client/labels';

type Target = 'live' | 'held' | 'removed';
const ACTIONS = {
  live: {
    icon: CircleCheck,
    label: 'Approve',
    title: 'Make this product live?',
    lead: 'Buyers can see it, as long as the maker keeps it on sale.',
    done: 'The product is live',
  },
  held: {
    icon: EyeOff,
    label: 'Put on hold',
    title: 'Put this product on hold?',
    lead: 'It is hidden from buyers at once. Tell the maker what to change; approve it again after that.',
    done: 'The product is on hold',
  },
  removed: {
    icon: Ban,
    label: 'Remove',
    title: 'Remove this product?',
    lead: 'It is hidden from buyers. Use this when the product may not be sold here at all.',
    done: 'The product is removed',
  },
} as const;

export default function Product({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const { data: p, error, reload } = useData<AdminProductDetail>(`products/${id}`);
  const { refresh } = useCounts();
  const [photo, setPhoto] = useState(0);
  const [to, setTo] = useState<Target | null>(null);
  useCrumb(p && (p.title ?? 'Untitled draft'));
  if (error || !p) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const shown = p.photos[photo] ?? p.photos[0];
  const choices = (['live', 'held', 'removed'] as const).filter((t) => t !== p.moderationStatus);
  return (
    <>
      <PageHeader
        title={p.title ?? 'Untitled draft'}
        lead={p.titleTa && <span lang="ta">{p.titleTa}</span>}
        badges={
          <>
            <Status kind="moderation" value={p.moderationStatus} />
            <Status kind="product" value={p.status} />
          </>
        }
        actions={
          may('POST /admin/products/:id/moderate') &&
          choices.map((t) => (
            <Button
              key={t}
              icon={ACTIONS[t].icon}
              variant={t === 'live' ? 'primary' : t === 'removed' ? 'danger' : 'default'}
              onClick={() => setTo(t)}
            >
              {ACTIONS[t].label}
            </Button>
          ))
        }
      />
      {p.openReports > 0 && (
        <div style={{ marginBottom: '1.25rem' }}>
          <Notice tone="warn">
            {plural(p.openReports, 'open report')} about this product.{' '}
            <Link href="/reports">Open the reports</Link>
          </Notice>
        </div>
      )}
      <div className="grid main-side">
        <div className="stack loose">
          <Card title="Photos">
            {shown ? (
              <div className="stack">
                <div className="gallery-main">
                  <img
                    src={shown.full}
                    alt={`${p.title ?? 'Product'}, photo ${p.photos.indexOf(shown) + 1} of ${p.photos.length}`}
                  />
                </div>
                {p.photos.length > 1 && (
                  <div className="gallery-strip" role="group" aria-label="Photos">
                    {p.photos.map((x, i) => (
                      <button
                        key={x.id}
                        type="button"
                        aria-label={`Photo ${i + 1}`}
                        aria-pressed={x === shown}
                        onClick={() => setPhoto(i)}
                      >
                        <img src={x.thumb} alt="" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Empty icon={ImageOff} title="No photos yet" small />
            )}
          </Card>
          <Card title="Description">
            {p.description || p.descriptionTa ? (
              <div className="stack">
                {p.description && <p className="prose">{p.description}</p>}
                {p.descriptionTa && (
                  <p className="prose" lang="ta">
                    {p.descriptionTa}
                  </p>
                )}
              </div>
            ) : (
              <p className="muted">The maker wrote no description.</p>
            )}
          </Card>
        </div>
        <div className="stack loose side-col">
          <Card title="Maker">
            <Who
              photo={<Avatar name={p.shop.businessName} src={p.shop.photoUrl} />}
              title={<Link href={`/sellers/${p.shop.id}`}>{p.shop.businessName}</Link>}
              sub={`@${p.shop.handle}`}
            />
          </Card>
          <Card title="Prices and stock">
            {p.variants.length === 0 ? (
              <p className="muted">No price yet.</p>
            ) : (
              <Facts
                money
                items={p.variants.map((v) => [
                  v.label ?? 'One size',
                  `${money(v.pricePaise)}, ${v.stock > 0 ? `${count(v.stock)} left` : p.madeToOrder ? 'made to order' : 'sold out'}`,
                ])}
              />
            )}
          </Card>
          <Card title="Details">
            <Facts
              items={[
                ['Category', p.categoryName],
                ['Made to order', p.madeToOrder ? 'Yes' : 'No'],
                p.leadTimeDays !== null && ['Time to make', plural(p.leadTimeDays, 'day')],
                [
                  'Handed over by',
                  p.fulfilmentModes.length
                    ? p.fulfilmentModes.map((m) => FULFILMENT[m] ?? m).join(', ')
                    : null,
                ],
                ['Sold', plural(p.sold, 'piece')],
                ['Added', when(p.createdAt)],
                ['Published', p.publishedAt ? when(p.publishedAt) : 'Not yet'],
                ['Last changed', when(p.updatedAt)],
              ]}
            />
          </Card>
          {p.history && p.history.length > 0 && (
            <Card title="What staff did">
              <Timeline
                items={p.history.map((h) => ({
                  key: h.id,
                  title: actionLabel(h.action),
                  sub: (
                    <>
                      {h.adminName ?? 'A staff member'}, {when(h.createdAt)}
                      {h.reason && <div className="prose">{h.reason}</div>}
                    </>
                  ),
                }))}
              />
            </Card>
          )}
        </div>
      </div>
      {to && (
        <ConfirmAction
          title={ACTIONS[to].title}
          lead={ACTIONS[to].lead}
          label={ACTIONS[to].label}
          danger={to !== 'live'}
          path={`products/${p.id}/moderate`}
          body={(reason) => ({ status: to, reason })}
          done={ACTIONS[to].done}
          onClose={() => setTo(null)}
          onDone={() => {
            reload();
            refresh();
          }}
        />
      )}
    </>
  );
}
