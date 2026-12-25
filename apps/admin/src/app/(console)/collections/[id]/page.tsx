'use client';

import type { AdminCollectionView } from '@xatu/shared';
import { Ban, CircleCheck, EyeOff } from 'lucide-react';
import { use, useState } from 'react';
import { CollectionEditor, DotPhoto } from '@/components/collection-editor';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  Button,
  Card,
  ErrorState,
  Loading,
  Notice,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';

type To = 'live' | 'held' | 'removed';
const ASK: Record<To, { title: string; lead: string; label: string; done: string }> = {
  live: {
    title: 'Show this collection to buyers?',
    lead: 'It appears on Home, on its category page and in the maker’s shop.',
    label: 'Approve',
    done: 'The collection is live',
  },
  held: {
    title: 'Put this collection on hold?',
    lead: 'Buyers stop seeing it. A maker sees your reason.',
    label: 'Hold',
    done: 'The collection is on hold',
  },
  removed: {
    title: 'Remove this collection?',
    lead: 'Buyers stop seeing it and its photo is deleted. This can’t be undone. A maker sees your reason.',
    label: 'Remove',
    done: 'The collection is removed',
  },
};

export default function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const { refresh } = useCounts();
  const { data: c, error, reload } = useData<AdminCollectionView>(`collections/${id}`);
  const [to, setTo] = useState<To | null>(null);
  useCrumb(c?.titleEn);
  if (error || !c) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const hidden = c.products.filter((p) => !p.visible).length;
  return (
    <>
      <PageHeader
        title={c.titleEn}
        lead={`Made by ${c.shop?.businessName ?? 'Varor staff'}, ${when(c.createdAt)}`}
        badges={<Status kind="moderation" value={c.status} />}
      />
      <div className="stack loose">
        {c.heldReason && <Notice tone="warn">{c.heldReason}</Notice>}
        {hidden > 0 && (
          <Notice tone="warn">
            Buyers can’t see {hidden} of its products now. With fewer than two left, the whole
            collection is hidden.
          </Notice>
        )}
        {may('POST /admin/collections/:id/moderation') && c.status !== 'removed' && (
          <Card title="Decision">
            <div className="row">
              {c.status !== 'live' && (
                <Button variant="primary" icon={CircleCheck} onClick={() => setTo('live')}>
                  Approve
                </Button>
              )}
              {c.status !== 'held' && (
                <Button icon={EyeOff} onClick={() => setTo('held')}>
                  Hold
                </Button>
              )}
              <Button variant="danger" icon={Ban} onClick={() => setTo('removed')}>
                Remove
              </Button>
            </div>
          </Card>
        )}
        {may('POST /admin/collections/:id') && c.status !== 'removed' ? (
          <CollectionEditor key={c.updatedAt} saved={c} onSaved={reload} />
        ) : (
          <Card title="Photo">
            {c.photo && <DotPhoto src={c.photo.urls.full} dots={c.products} />}
          </Card>
        )}
      </div>
      {to && (
        <ConfirmAction
          title={ASK[to].title}
          lead={ASK[to].lead}
          label={ASK[to].label}
          danger={to !== 'live'}
          minReason={5}
          path={`collections/${c.id}/moderation`}
          body={(reason) => ({ status: to, reason, seen: c.updatedAt })}
          done={ASK[to].done}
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
