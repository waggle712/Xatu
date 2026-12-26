'use client';

import type { AdminReelDetail } from '@xatu/shared';
import { Ban, CircleCheck, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { ConfirmAction } from './ui/confirm';
import { Button, Card } from './ui/primitives';

/** The API accepts reasons of 5 to 500 characters (after trimming). */
export const REEL_MIN_REASON = 5;

type Target = 'live' | 'held' | 'removed';

/** What each choice is called. Setting a live reel to live again still closes its open reports. */
export function reelActionLabel(current: AdminReelDetail['status'], to: Target): string {
  if (to === 'held') return 'Hold';
  if (to === 'removed') return 'Remove';
  if (current === 'pending') return 'Approve';
  return current === 'live' ? 'Keep live and close open reports' : 'Restore to live';
}

const ASK: Record<Target, { title: string; lead: string; done: string }> = {
  live: {
    title: 'Let buyers watch this reel?',
    lead: 'It is shown to buyers, and any open reports on it are closed. A maker whose new reel you approve is told.',
    done: 'The reel is live',
  },
  held: {
    title: 'Put this reel on hold?',
    lead: 'It is hidden from buyers while staff check it. The reason is shown to the maker.',
    done: 'The reel is on hold',
  },
  removed: {
    title: 'Remove this reel?',
    lead: 'It is hidden from buyers for good. The reason is shown to the maker.',
    done: 'The reel is removed',
  },
};

/** Approve, hold or remove a reel, each with a required reason. */
export function ReelModeration(props: {
  reelId: string;
  status: AdminReelDetail['status'];
  openReports: number;
  onDone: () => void;
}) {
  const { status } = props;
  const [to, setTo] = useState<Target | null>(null);
  // Live → live only does something when there are reports to close.
  const canKeep = status !== 'live' || props.openReports > 0;
  return (
    <Card title="Decision">
      <div className="stack">
        <div className="row">
          {canKeep && (
            <Button variant="primary" icon={CircleCheck} onClick={() => setTo('live')}>
              {reelActionLabel(status, 'live')}
            </Button>
          )}
          {status !== 'held' && (
            <Button icon={EyeOff} onClick={() => setTo('held')}>
              {reelActionLabel(status, 'held')}
            </Button>
          )}
          {status !== 'removed' && (
            <Button variant="danger" icon={Ban} onClick={() => setTo('removed')}>
              {reelActionLabel(status, 'removed')}
            </Button>
          )}
        </div>
        <p className="muted small">
          {canKeep
            ? "Restoring closes this reel's open reports. Hold and remove show your reason to the maker."
            : 'Hold and remove hide the reel at once and show your reason to the maker.'}
        </p>
      </div>
      {to && (
        <ConfirmAction
          title={ASK[to].title}
          lead={ASK[to].lead}
          label={reelActionLabel(status, to)}
          danger={to !== 'live'}
          minReason={REEL_MIN_REASON}
          path={`reels/${props.reelId}/moderation`}
          body={(reason) => ({ status: to, reason })}
          done={ASK[to].done}
          onClose={() => setTo(null)}
          onDone={props.onDone}
        />
      )}
    </Card>
  );
}
