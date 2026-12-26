import type { AdminReelItem } from '@xatu/shared';
import { Eye, Flag, Heart, MessageCircle, Play, ShoppingBag, VideoOff } from 'lucide-react';
import Link from 'next/link';
import { when } from '@/lib/client/api';
import { ago, clock, count, plural } from '@/lib/client/format';
import { Avatar, Badge, Status } from './ui/primitives';

export function Engagement({ stats }: { stats: AdminReelItem['stats'] }) {
  return (
    <div className="engage">
      <span title="Views">
        <Eye size={15} aria-hidden />
        {count(stats.views)}
        <span className="sr-only"> views</span>
      </span>
      <span title="Likes">
        <Heart size={15} aria-hidden />
        {count(stats.likes)}
        <span className="sr-only"> likes</span>
      </span>
      <span title="Comments">
        <MessageCircle size={15} aria-hidden />
        {count(stats.comments)}
        <span className="sr-only"> comments</span>
      </span>
      <span title="Opened a product from it">
        <ShoppingBag size={15} aria-hidden />
        {count(stats.productTaps)}
        <span className="sr-only"> product taps</span>
      </span>
    </div>
  );
}

/** One reel in the gallery: its real cover, who made it, and how it is doing. */
export function ReelCard({ reel: r, onPlay }: { reel: AdminReelItem; onPlay?: () => void }) {
  const caption = r.caption.trim() || 'No caption';
  return (
    <article className="reel-card">
      <div className="cover">
        {r.coverUrl ? (
          <img src={r.coverUrl} alt="" loading="lazy" />
        ) : (
          <VideoOff size={30} aria-hidden />
        )}
        <div className="on tl">
          {r.deleted ? (
            <Badge>Deleted by the maker</Badge>
          ) : r.needsReview ? (
            <Badge tone="warn">Waiting for approval</Badge>
          ) : (
            <Status kind="moderation" value={r.status} />
          )}
          {r.openReports > 0 && (
            <Badge tone="bad">
              <Flag size={12} aria-hidden /> {plural(r.openReports, 'report')}
            </Badge>
          )}
        </div>
        {onPlay && !r.deleted && (
          <button type="button" className="play" aria-label={`Play: ${caption}`} onClick={onPlay}>
            <span>
              <Play size={24} fill="currentColor" aria-hidden />
            </span>
          </button>
        )}
        <div className="on br">{clock(r.durationMs)}</div>
      </div>
      <div className="body">
        <Link className="row-link caption" href={`/reels/${r.id}`}>
          {caption}
        </Link>
        <div className="who-cell">
          <Avatar name={r.shop.businessName} src={r.shop.photoUrl} />
          <div>
            <span className="small strong clip">{r.shop.businessName}</span>
            <span className="s" title={when(r.createdAt)}>
              {ago(r.createdAt)}
            </span>
          </div>
        </div>
        <Engagement stats={r.stats} />
      </div>
    </article>
  );
}
