import type { ReactNode } from 'react';
import type { AdminReelDetail } from '@xatu/shared';
import { when } from '@/lib/client/api';

const HELD_REASONS: Record<string, string> = {
  auto_hidden_reports: 'Hidden automatically after reports',
  held_after_report: 'Held after a report review',
};
export const heldReasonText = (code: string) => HELD_REASONS[code] ?? code;

const show = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));

/** One reel for staff: video, status, products, edit history, reports. `actions` is the moderation form. */
export function ReelDetailView({ reel, actions }: { reel: AdminReelDetail; actions?: ReactNode }) {
  return (
    <>
      <h1>Reel</h1>
      <p className="muted">
        {reel.shop.businessName} (@{reel.shop.handle}) · posted {when(reel.createdAt)}
      </p>
      <div className="card stack">
        {reel.videoUrl ? (
          <video
            controls
            preload="metadata"
            src={reel.videoUrl}
            poster={reel.coverUrl ?? undefined}
            style={{ maxWidth: '24rem', width: '100%' }}
          />
        ) : (
          <p className="muted">The video is not available.</p>
        )}
        <p>
          Status: <span className="badge">{reel.status}</span>
          {reel.deleted && (
            <>
              {' '}
              <span className="badge">deleted by seller</span>
            </>
          )}
        </p>
        {reel.heldReason && <p>Held reason: {heldReasonText(reel.heldReason)}</p>}
        {reel.status === 'held' && (
          <p className="muted">Dismissing reports doesn&apos;t unhide a reel; use Restore here.</p>
        )}
        <p>{reel.caption.trim() ? reel.caption : <span className="muted">No caption</span>}</p>
        <p className="muted">
          {Math.round(reel.durationMs / 1000)} s · {reel.stats.views} views · {reel.stats.likes}{' '}
          likes · {reel.stats.productTaps} product taps
        </p>
      </div>

      <h2>Products</h2>
      {reel.products.length === 0 ? (
        <p className="muted">No products tagged.</p>
      ) : (
        <ul>
          {reel.products.map((p) => (
            <li key={p.id}>
              {p.title ?? 'Untitled draft'} <span className="badge">{p.status}</span>{' '}
              <span className="badge">{p.moderationStatus}</span>
            </li>
          ))}
        </ul>
      )}

      <h2>Edit history</h2>
      {reel.edits.length === 0 ? (
        <p className="muted">Never edited.</p>
      ) : (
        <ul>
          {reel.edits.map((e, i) => (
            <li key={`${i}-${e.createdAt}`}>
              {when(e.createdAt)}: {show(e.before)} → {show(e.after)}
            </li>
          ))}
        </ul>
      )}

      <h2>Reports ({reel.openReports} open)</h2>
      {reel.reports.length === 0 ? (
        <p className="muted">No reports.</p>
      ) : (
        <ul>
          {reel.reports.map((r) => (
            <li key={r.id}>
              {r.reason.replaceAll('_', ' ')} <span className="badge">{r.status}</span> ·{' '}
              {when(r.createdAt)}
              {r.details ? <span className="muted"> · {r.details}</span> : null}
            </li>
          ))}
        </ul>
      )}

      {actions && (
        <>
          <h2>Moderation</h2>
          <div className="card">{actions}</div>
        </>
      )}
    </>
  );
}
