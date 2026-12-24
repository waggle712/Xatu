'use client';

import { type HomeView, WORK_MODES } from '@xatu/shared';
import { LogIn, LogOut } from 'lucide-react';
import { useState } from 'react';
import { MODE } from '@/lib/client/labels';
import { Button } from '../ui/primitives';
import { timeOf, usePost } from './bits';

/** One press in the morning, one in the evening. Nothing else is measured. */
export function CheckInOut(props: {
  today: HomeView['attendance'];
  leave: string | null;
  onDone: () => void;
}) {
  const { today, leave } = props;
  const [mode, setMode] = useState<(typeof WORK_MODES)[number]>('office');
  const { post, busy } = usePost();
  const send = (action: 'in' | 'out') =>
    void post(
      'people/attendance/check',
      { action, mode },
      action === 'in' ? 'You are checked in. Have a good day.' : 'You are checked out. Rest well.',
      props.onDone,
    );
  if (today?.in && today.out)
    return (
      <span>
        Checked in {timeOf(today.in)}, out {timeOf(today.out)}
      </span>
    );
  if (today?.in)
    return (
      <>
        <span>Checked in at {timeOf(today.in)}</span>
        <Button icon={LogOut} busy={busy !== null} onClick={() => send('out')}>
          Check out
        </Button>
      </>
    );
  if (leave) return <span>You are on leave today: {leave}</span>;
  return (
    <span className="row tight">
      <select
        className="input"
        aria-label="Where you work today"
        style={{ width: 'auto' }}
        value={mode}
        onChange={(e) => setMode(e.target.value as typeof mode)}
      >
        {WORK_MODES.map((m) => (
          <option key={m} value={m}>
            {MODE[m]}
          </option>
        ))}
      </select>
      <Button icon={LogIn} busy={busy !== null} onClick={() => send('in')}>
        Check in
      </Button>
    </span>
  );
}
