'use client';

import { use, useCallback, useEffect, useState } from 'react';
import type { AdminReelDetail } from '@xatu/shared';
import { ReelDetailView } from '@/components/reel-detail-view';
import { ReelModeration } from '@/components/reel-moderation';
import { useMay } from '@/components/staff-context';
import { apiGet } from '@/lib/client/api';

export default function ReelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const [reel, setReel] = useState<AdminReelDetail | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setReel(await apiGet<AdminReelDetail>(`reels/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <div role="alert">
        <p className="error">{error}</p>
        <button onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  if (!reel) return <p className="muted">Loading…</p>;
  return (
    <ReelDetailView
      reel={reel}
      actions={
        may('POST /admin/reels/:id/moderation') && !reel.deleted ? (
          <ReelModeration reelId={reel.id} status={reel.status} onDone={() => void load()} />
        ) : null
      }
    />
  );
}
