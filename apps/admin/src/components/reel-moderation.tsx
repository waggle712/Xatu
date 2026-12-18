'use client';

import { useState } from 'react';
import type { AdminReelDetail } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';

/** The API accepts reasons of 5 to 500 characters (after trimming). */
export const REEL_MIN_REASON = 5;

type Target = 'live' | 'held' | 'removed';

/** What each choice is called. Setting a live reel to live again still closes its open reports. */
export function reelActionLabel(current: AdminReelDetail['status'], to: Target): string {
  if (to === 'held') return 'Hold';
  if (to === 'removed') return 'Remove';
  return current === 'live' ? 'Set live again and close open reports' : 'Restore to live';
}

/** Hold, remove or restore a reel, with a required reason. */
export function ReelModeration({
  reelId,
  status,
  onDone,
}: {
  reelId: string;
  status: AdminReelDetail['status'];
  onDone: () => void;
}) {
  const [to, setTo] = useState<Target>(status === 'live' ? 'held' : 'live');
  const label = reelActionLabel(status, to);
  return (
    <ActionForm
      label={label}
      danger={to !== 'live'}
      minReason={REEL_MIN_REASON}
      path={`reels/${reelId}/moderation`}
      body={(reason) => ({ status: to, reason })}
      onDone={() => onDone()}
    >
      <label>
        Action
        <select value={to} onChange={(e) => setTo(e.target.value as Target)}>
          {(['held', 'removed', 'live'] as const).map((t) => (
            <option key={t} value={t}>
              {reelActionLabel(status, t)}
            </option>
          ))}
        </select>
      </label>
      {to === 'live' ? (
        <p className="muted">Restoring closes this reel&apos;s open reports.</p>
      ) : (
        <p className="muted">The reason is shown to the seller.</p>
      )}
    </ActionForm>
  );
}
