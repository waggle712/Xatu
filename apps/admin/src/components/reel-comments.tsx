'use client';

import type { AdminReelComment } from '@xatu/shared';
import { MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { ago, plural } from '@/lib/client/format';
import { heldReasonText } from './reel-detail-view';
import { useMay } from './staff-context';
import { ConfirmAction } from './ui/confirm';
import { Badge, Button, Card, Empty, ErrorState, Loading } from './ui/primitives';
import { useList } from './use-list';

/** What people wrote under a reel, with hide and show. The reason goes to the audit log. */
export function ReelComments({ reelId }: { reelId: string }) {
  const may = useMay();
  const list = useList<AdminReelComment>(`reels/${reelId}/comments`);
  const [asking, setAsking] = useState<AdminReelComment | null>(null);
  const hide = asking?.status === 'live';
  return (
    <Card title="Comments" flush>
      {list.state === 'error' && list.items.length === 0 ? (
        <ErrorState message={list.error} retry={list.reload} />
      ) : list.state === 'loading' && list.items.length === 0 ? (
        <Loading rows={2} />
      ) : list.items.length === 0 ? (
        <Empty icon={MessageCircle} title="Nobody commented yet" small />
      ) : (
        <ul className="mini-list">
          {list.items.map((c) => (
            <li key={c.id}>
              <div>
                <div className="row tight">
                  <span className="strong">{c.author ?? 'Someone'}</span>
                  {c.byMaker && <Badge tone="info">Maker</Badge>}
                  {c.status === 'held' && <Badge tone="warn">Hidden</Badge>}
                  {c.openReports > 0 && (
                    <Badge tone="bad">{plural(c.openReports, 'open report')}</Badge>
                  )}
                </div>
                <p className="prose">{c.body}</p>
                <div className="muted small">
                  {ago(c.createdAt)}
                  {c.heldReason && `. ${heldReasonText(c.heldReason)}`}
                </div>
              </div>
              {may('POST /admin/reel-comments/:id/moderation') && (
                <span className="row tight">
                  {(c.status === 'held' || c.openReports > 0) && (
                    <Button size="sm" onClick={() => setAsking({ ...c, status: 'held' })}>
                      {c.status === 'held' ? 'Show' : 'Keep'}
                    </Button>
                  )}
                  {c.status === 'live' && (
                    <Button size="sm" onClick={() => setAsking(c)}>
                      Hide
                    </Button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.more && (
        <div className="card-body">
          <Button size="sm" onClick={list.more} busy={list.state === 'loading'}>
            Load more
          </Button>
        </div>
      )}
      {asking && (
        <ConfirmAction
          title={hide ? 'Hide this comment?' : 'Show this comment?'}
          lead={
            hide
              ? 'Nobody sees it under the reel any more.'
              : 'Everyone sees it, and the open reports on it are closed.'
          }
          label={hide ? 'Hide comment' : 'Show comment'}
          danger={hide}
          minReason={5}
          path={`reel-comments/${asking.id}/moderation`}
          body={(reason) => ({ status: hide ? 'held' : 'live', reason })}
          done={hide ? 'The comment is hidden' : 'The comment is shown'}
          onClose={() => setAsking(null)}
          onDone={list.reload}
        />
      )}
    </Card>
  );
}
