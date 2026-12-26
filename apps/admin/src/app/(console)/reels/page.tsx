'use client';

import type { AdminReelDetail, AdminReelItem } from '@xatu/shared';
import { Clapperboard, Flag } from 'lucide-react';
import { useCallback, useState } from 'react';
import { ReelCard } from '@/components/reel-card';
import { ReelVideo } from '@/components/reel-video';
import { useCounts } from '@/components/shell/counts';
import { Modal } from '@/components/ui/dialog';
import { SearchField, useFilters, withQuery } from '@/components/ui/filters';
import {
  Button,
  Empty,
  ErrorState,
  Kpi,
  LinkButton,
  Loading,
  PageHeader,
  Skeleton,
  Tabs,
} from '@/components/ui/primitives';
import { useData, useList } from '@/components/use-list';
import { count } from '@/lib/client/format';

const TABS = [
  ['', 'All'],
  ['waiting', 'Waiting for approval'],
  ['reported', 'Reported'],
  ['live', 'Live'],
  ['held', 'On hold'],
  ['removed', 'Removed'],
] as const;

export default function Reels() {
  const { values: f, set } = useFilters(['show', 'shop']);
  const { counts } = useCounts();
  const n = counts?.reels;
  const reported = f.show === 'reported';
  const waiting = f.show === 'waiting';
  const list = useList<AdminReelItem>(
    withQuery('reels', {
      status: reported || waiting ? '' : f.show,
      reported: reported ? 'true' : '',
      waiting: waiting ? 'true' : '',
      shop: f.shop,
    }),
  );
  const [playing, setPlaying] = useState<AdminReelItem | null>(null);
  const search = useCallback((shop: string) => set({ shop }), [set]);
  const total = n
    ? (n.live ?? 0) + (n.held ?? 0) + (n.removed ?? 0) + (n.pending ?? 0) + n.deleted
    : undefined;
  const numbers: Record<string, number | undefined> = {
    '': total,
    waiting: n?.waiting,
    reported: n?.reported,
    live: n?.live ?? 0,
    held: n?.held ?? 0,
    removed: n?.removed ?? 0,
  };
  return (
    <>
      <PageHeader
        title="Reels"
        lead="Watch each new reel and approve it before buyers see it. Hold or remove what breaks the rules."
      />
      <div className="stack loose">
        {n && (
          <div className="kpis tight">
            <Kpi
              label="All reels"
              value={count(total ?? 0)}
              note={n.deleted ? `${count(n.deleted)} deleted by the maker` : undefined}
            />
            <Kpi
              label="Waiting for approval"
              value={count(n.waiting)}
              note={n.waiting ? 'Makers wait for these' : 'Nothing waits'}
              href="/reels?show=waiting"
              alert={n.waiting > 0}
            />
            <Kpi label="Live" value={count(n.live ?? 0)} note="Buyers can watch these" />
            <Kpi label="On hold" value={count(n.held ?? 0)} note="Hidden while staff check" />
            <Kpi
              icon={Flag}
              label="Reported"
              value={count(n.reported)}
              note={n.reported ? 'Watch these first' : 'No open reports'}
              href="/reels?show=reported"
              alert={n.reported > 0}
            />
          </div>
        )}
        <div>
          <Tabs
            label="Show"
            value={f.show}
            onChange={(show) => set({ show })}
            tabs={TABS.map(([value, label]) => ({
              value: value as string,
              label,
              n: n ? numbers[value] : undefined,
            }))}
          />
          <div className="toolbar">
            <SearchField
              label="Shop"
              placeholder="The shop’s exact handle, for example test-clay"
              value={f.shop}
              onChange={search}
            />
          </div>
          {list.state === 'error' && list.items.length === 0 ? (
            <div className="card">
              <ErrorState message={list.error} retry={list.reload} />
            </div>
          ) : list.state === 'loading' && list.items.length === 0 ? (
            <div className="reel-grid" aria-busy>
              <span className="sr-only">Loading</span>
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="reel-card">
                  <Skeleton h="19rem" />
                  <div className="body">
                    <Skeleton />
                    <Skeleton w="60%" />
                  </div>
                </div>
              ))}
            </div>
          ) : list.items.length === 0 ? (
            <div className="card">
              <Empty
                icon={Clapperboard}
                title={
                  f.shop
                    ? 'This shop has no reels here'
                    : waiting
                      ? 'No reel waits for approval'
                      : reported
                        ? 'No reel has an open report'
                        : f.show
                          ? 'No reels in this state'
                          : 'No reels yet'
                }
              >
                {f.shop
                  ? 'Type the shop’s full handle, without the @.'
                  : !f.show && 'They appear here as soon as makers post them.'}
              </Empty>
            </div>
          ) : (
            <div className="stack loose">
              <div className="reel-grid">
                {list.items.map((r) => (
                  <ReelCard key={r.id} reel={r} onPlay={() => setPlaying(r)} />
                ))}
              </div>
              {list.more && (
                <div style={{ textAlign: 'center' }}>
                  <Button onClick={list.more} busy={list.state === 'loading'}>
                    {list.state === 'loading' ? 'Loading…' : 'Load more'}
                  </Button>
                </div>
              )}
              {list.state === 'error' && <p className="error">{list.error}</p>}
            </div>
          )}
        </div>
      </div>
      {playing && <Preview reel={playing} onClose={() => setPlaying(null)} />}
    </>
  );
}

/** Plays one reel without leaving the gallery. The video link is asked for only now. */
function Preview({ reel, onClose }: { reel: AdminReelItem; onClose: () => void }) {
  const { data, error, reload } = useData<AdminReelDetail>(`reels/${reel.id}`);
  return (
    <Modal
      title={reel.shop.businessName}
      lead={reel.caption.trim() || 'No caption'}
      onClose={onClose}
    >
      <div className="stack">
        {error ? (
          <ErrorState message={error} retry={reload} />
        ) : !data ? (
          <Loading rows={2} tall />
        ) : (
          <div className="phone in-modal">
            <ReelVideo reel={data} src={data.videoUrl} autoPlay />
          </div>
        )}
        <div className="modal-actions">
          <LinkButton href={`/reels/${reel.id}`} variant="primary">
            Review this reel
          </LinkButton>
        </div>
      </div>
    </Modal>
  );
}
