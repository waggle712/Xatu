import type { AdminReelDetail } from '@xatu/shared';
import { Flag, VideoOff } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { when } from '@/lib/client/api';
import { ago, clock, count } from '@/lib/client/format';
import { REPORT_REASON, words } from '@/lib/client/labels';
import {
  Avatar,
  Badge,
  Card,
  Empty,
  Facts,
  LinkButton,
  Notice,
  PageHeader,
  Status,
  Who,
} from './ui/primitives';

const HELD_REASONS: Record<string, string> = {
  auto_hidden_reports: 'Hidden automatically after reports',
  held_after_report: 'Held after a report review',
};
export const heldReasonText = (code: string) => HELD_REASONS[code] ?? code;

const show = (v: unknown) => (typeof v === 'string' ? v || 'Empty' : JSON.stringify(v, null, 2));

/** One reel for staff: the video beside everything needed to decide. `actions` is that decision. */
export function ReelDetailView({ reel, actions }: { reel: AdminReelDetail; actions?: ReactNode }) {
  const caption = reel.caption.trim();
  return (
    <>
      <PageHeader
        title={`Reel by ${reel.shop.businessName}`}
        lead={`Posted ${when(reel.createdAt)}, ${clock(reel.durationMs)} long`}
        badges={
          <>
            <Status kind="moderation" value={reel.status} />
            {reel.openReports > 0 && <Badge tone="bad">{reel.openReports} open reports</Badge>}
            {reel.deleted && <Badge>Deleted by the maker</Badge>}
          </>
        }
      />
      <div className="reel-layout">
        <div className="phone">
          {reel.videoUrl ? (
            <video
              controls
              playsInline
              preload="metadata"
              src={reel.videoUrl}
              poster={reel.coverUrl ?? undefined}
              aria-label={`Reel by ${reel.shop.businessName}`}
            />
          ) : (
            <div className="stack" style={{ justifyItems: 'center', textAlign: 'center' }}>
              <VideoOff size={34} aria-hidden style={{ margin: '0 auto' }} />
              <p>The video is not available.</p>
            </div>
          )}
        </div>
        <div className="stack loose">
          {reel.heldReason && (
            <Notice tone="warn">
              {heldReasonText(reel.heldReason)}
              {reel.status === 'held' && (
                <div className="small">
                  Dismissing reports doesn&apos;t unhide a reel; use Restore here.
                </div>
              )}
            </Notice>
          )}
          {actions}
          <Card title="Maker">
            <div className="between">
              <Who
                photo={<Avatar name={reel.shop.businessName} src={reel.shop.photoUrl} />}
                title={reel.shop.businessName}
                sub={`@${reel.shop.handle}`}
              />
              <LinkButton size="sm" href={`/sellers/${reel.shop.id}`}>
                Open the shop
              </LinkButton>
            </div>
          </Card>
          <Card title="Caption">
            {caption ? (
              <p className="prose">{caption}</p>
            ) : (
              <p className="muted">The maker wrote no caption.</p>
            )}
          </Card>
          <Card title="How it is doing">
            <Facts
              items={[
                ['Views', count(reel.stats.views)],
                ['Likes', count(reel.stats.likes)],
                ['Opened a product from it', count(reel.stats.productTaps)],
              ]}
            />
          </Card>
          <Card
            title="Reports"
            note={reel.reports.length ? `${reel.openReports} still open` : undefined}
            flush
          >
            {reel.reports.length === 0 ? (
              <Empty icon={Flag} title="Nobody reported this reel" small />
            ) : (
              <ul className="mini-list">
                {reel.reports.map((r) => (
                  <li key={r.id}>
                    <div>
                      <div className="strong">{REPORT_REASON[r.reason] ?? words(r.reason)}</div>
                      {r.details && <p className="prose small">{r.details}</p>}
                      <div className="muted small">{ago(r.createdAt)}</div>
                    </div>
                    <Status kind="report" value={r.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Products in it" flush>
            {reel.products.length === 0 ? (
              <p className="muted card-body">No products are tagged.</p>
            ) : (
              <ul className="mini-list">
                {reel.products.map((p) => (
                  <li key={p.id}>
                    <Link className="row-link strong" href={`/products/${p.id}`}>
                      {p.title ?? 'Untitled draft'}
                    </Link>
                    <span className="row tight">
                      <Status kind="product" value={p.status} />
                      <Status kind="moderation" value={p.moderationStatus} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {reel.edits.length > 0 && (
            <Card title="Edits by the maker">
              <ul className="stack">
                {reel.edits.map((e, i) => (
                  <li key={`${i}-${e.createdAt}`} className="stack tight">
                    <div className="muted small">{when(e.createdAt)}</div>
                    <div className="diff">
                      <div>
                        <div className="small strong">Before</div>
                        <pre>{show(e.before)}</pre>
                      </div>
                      <div>
                        <div className="small strong">After</div>
                        <pre>{show(e.after)}</pre>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
