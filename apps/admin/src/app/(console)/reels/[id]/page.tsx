'use client';

import type { AdminReelDetail } from '@xatu/shared';
import { use } from 'react';
import { ReelComments } from '@/components/reel-comments';
import { ReelDetailView } from '@/components/reel-detail-view';
import { ReelModeration } from '@/components/reel-moderation';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
import { ErrorState, Loading } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';

export default function ReelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const { refresh } = useCounts();
  const { data: reel, error, reload } = useData<AdminReelDetail>(`reels/${id}`);
  useCrumb(reel && (reel.caption.trim() || `Reel by ${reel.shop.businessName}`));
  if (error || !reel) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  return (
    <ReelDetailView
      reel={reel}
      comments={may('GET /admin/reels/:id/comments') ? <ReelComments reelId={reel.id} /> : null}
      actions={
        may('POST /admin/reels/:id/moderation') && !reel.deleted ? (
          <ReelModeration
            reelId={reel.id}
            status={reel.status}
            openReports={reel.openReports}
            onDone={() => {
              reload();
              refresh();
            }}
          />
        ) : null
      }
    />
  );
}
