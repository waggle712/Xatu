'use client';

import type { AdminReelItem } from '@xatu/shared';
import { VideoOff } from 'lucide-react';
import { useState } from 'react';

/**
 * A reel's own video. The link to a held or removed reel works for a short time only, so a video
 * that stops loading says what to do instead of leaving a dead player.
 */
export function ReelVideo(props: {
  reel: Pick<AdminReelItem, 'coverUrl' | 'shop'>;
  src: string | null;
  autoPlay?: boolean;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!props.src || failed === props.src) {
    return (
      <div className="no-video" role="status">
        <VideoOff size={34} aria-hidden />
        <p>
          {props.src
            ? 'The video could not be loaded. Reload the page to try again.'
            : 'The video is not available.'}
        </p>
      </div>
    );
  }
  return (
    <video
      controls
      playsInline
      autoPlay={props.autoPlay}
      preload="metadata"
      src={props.src}
      poster={props.reel.coverUrl ?? undefined}
      aria-label={`Reel by ${props.reel.shop.businessName}`}
      onError={() => setFailed(props.src)}
    />
  );
}
