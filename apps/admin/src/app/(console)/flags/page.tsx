'use client';

import type { FlagAdminView } from '@xatu/shared';
import { ToggleRight } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { Badge, Card, Empty, ErrorState, Loading, PageHeader } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago } from '@/lib/client/format';
import { FLAG_INFO, words } from '@/lib/client/labels';

const ADMINS = ['admin', 'super_admin'];
const info = (key: string) => FLAG_INFO[key] ?? { name: words(key), about: '' };

export default function Flags() {
  const me = useMe();
  const list = useList<FlagAdminView>('flags');
  const [open, setOpen] = useState<FlagAdminView | null>(null);
  const mayChange = (f: FlagAdminView) =>
    !!me && (ADMINS.includes(me.role) || (me.role === 'ops' && f.killSwitch));
  const group = (kill: boolean) => list.items.filter((f) => f.killSwitch === kill);
  const rows = (flags: FlagAdminView[]) => (
    <ul className="mini-list">
      {flags.map((f) => (
        <li key={f.key}>
          <div className="grow">
            <div className="row tight">
              <span className="strong">{info(f.key).name}</span>
              <State f={f} />
            </div>
            <p className="muted small">{info(f.key).about}</p>
            <p className="muted small">
              {f.updatedAt ? (
                <>
                  Changed <span title={when(f.updatedAt)}>{ago(f.updatedAt)}</span>
                  {f.updatedByName && ` by ${f.updatedByName}`}
                  {f.reason && `: ${f.reason}`}
                </>
              ) : (
                'Never changed'
              )}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={f.enabled}
            aria-label={info(f.key).name}
            disabled={!mayChange(f)}
            title={mayChange(f) ? undefined : 'Your role can’t change this'}
            onClick={() => setOpen(f)}
          />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <PageHeader
        title="Features and kill switches"
        lead="Every change asks for a reason and reaches the app within about 15 seconds."
      />
      {list.state === 'error' && list.items.length === 0 ? (
        <div className="card">
          <ErrorState message={list.error} retry={list.reload} />
        </div>
      ) : list.items.length === 0 ? (
        <div className="card">
          {list.state === 'loading' ? (
            <Loading />
          ) : (
            <Empty icon={ToggleRight} title="There are no switches" />
          )}
        </div>
      ) : (
        <div className="grid cols-2 top">
          <Card
            title="Kill switches"
            note="Normally on. Turn one off to stop that part at once when something is wrong. Operations and admins can change them."
            flush
          >
            {rows(group(true))}
          </Card>
          <Card title="Features" note="Start off. Only admins can change them." flush>
            {rows(group(false))}
          </Card>
        </div>
      )}
      {open && <Change f={open} onClose={() => setOpen(null)} onDone={list.reload} />}
    </>
  );
}

function State({ f }: { f: FlagAdminView }) {
  if (!f.enabled)
    return (
      <Badge tone={f.killSwitch ? 'bad' : 'neutral'}>{f.killSwitch ? 'Stopped' : 'Off'}</Badge>
    );
  return f.rolloutPercent < 100 ? (
    <Badge tone="info">On for {f.rolloutPercent}%</Badge>
  ) : (
    <Badge tone="good">On</Badge>
  );
}

function Change(props: { f: FlagAdminView; onClose: () => void; onDone: () => void }) {
  const { f } = props;
  const name = info(f.key).name;
  // Off → on; or, for a feature that is on, off or a different share of people.
  const [turnOn, setTurnOn] = useState(!f.enabled);
  const [rollout, setRollout] = useState(f.enabled ? f.rolloutPercent : 100);
  const share = !f.killSwitch && turnOn;
  return (
    <ConfirmAction
      title={
        f.killSwitch
          ? f.enabled
            ? `Stop ${name.toLowerCase()} now?`
            : `Start ${name.toLowerCase()} again?`
          : f.enabled
            ? `Change ${name}`
            : `Turn on ${name}?`
      }
      lead={f.killSwitch && turnOn ? 'It works again for everyone at once.' : info(f.key).about}
      label={turnOn ? (f.enabled ? 'Save the share' : 'Turn on') : 'Turn off'}
      danger={!turnOn}
      minReason={5}
      path={`flags/${f.key}`}
      body={(reason) => {
        if (turnOn && f.enabled && rollout === f.rolloutPercent)
          return `It is already on for ${rollout}%.`;
        if (share && (!Number.isInteger(rollout) || rollout < 1 || rollout > 100))
          return 'The share must be from 1 to 100%.';
        return {
          enabled: turnOn,
          rolloutPercent: f.killSwitch ? 100 : turnOn ? rollout : f.rolloutPercent,
          reason,
        };
      }}
      done={turnOn ? `${name} is on` : `${name} is off`}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {!f.killSwitch && f.enabled && (
        <fieldset className="choices">
          <legend>What to change</legend>
          <label className="choice">
            <input type="radio" name="to" checked={!turnOn} onChange={() => setTurnOn(false)} />
            <span>Turn it off for everyone</span>
          </label>
          <label className="choice">
            <input type="radio" name="to" checked={turnOn} onChange={() => setTurnOn(true)} />
            <span>Keep it on, for a different share of people</span>
          </label>
        </fieldset>
      )}
      {share && (
        <label className="field">
          Share of people (%)
          <input
            className="input"
            type="number"
            min={1}
            max={100}
            value={rollout}
            onChange={(e) => setRollout(e.target.valueAsNumber)}
          />
          <span className="hint">The same people keep it when you raise the share.</span>
        </label>
      )}
    </ConfirmAction>
  );
}
