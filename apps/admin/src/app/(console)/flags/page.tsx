'use client';

import { useState } from 'react';
import type { FlagAdminView } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { useMe } from '@/components/staff-context';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

const ADMINS = ['admin', 'super_admin'];

export default function Flags() {
  const me = useMe();
  const list = useList<FlagAdminView>('flags');
  const [open, setOpen] = useState<string | null>(null);
  const [rollout, setRollout] = useState(100);
  const mayChange = (f: FlagAdminView) =>
    !!me && (ADMINS.includes(me.role) || (me.role === 'ops' && f.killSwitch));
  return (
    <>
      <h1>Features and kill switches</h1>
      <p className="muted">
        Features start off. Kill switches start on; turning one off stops checkout, new shops or
        push campaigns within 15 seconds. Ops may flip kill switches; only admins change features.
      </p>
      <ListView
        {...list}
        rowKey={(f) => f.key}
        empty="No flags."
        columns={[
          {
            label: 'Flag',
            cell: (f) => (
              <>
                <code>{f.key}</code>
                {f.killSwitch && <span className="badge">kill switch</span>}
              </>
            ),
          },
          {
            label: 'State',
            cell: (f) => (
              <span className="badge">
                {f.enabled
                  ? f.rolloutPercent < 100
                    ? `on for ${f.rolloutPercent}%`
                    : 'on'
                  : 'off'}
              </span>
            ),
          },
          {
            label: 'Last change',
            cell: (f) => (f.updatedAt ? `${when(f.updatedAt)} · ${f.reason}` : 'default'),
          },
          {
            label: '',
            cell: (f) =>
              mayChange(f) ? (
                <button
                  onClick={() => {
                    setRollout(f.rolloutPercent);
                    setOpen(open === f.key ? null : f.key);
                  }}
                >
                  {open === f.key ? 'Close' : 'Change'}
                </button>
              ) : null,
          },
        ]}
        expanded={(f) =>
          open === f.key ? (
            <ActionForm
              label={f.enabled ? `Turn ${f.key} off` : `Turn ${f.key} on`}
              danger={f.killSwitch && f.enabled}
              path={`flags/${f.key}`}
              body={(reason) => ({
                enabled: !f.enabled,
                rolloutPercent: f.killSwitch ? 100 : rollout,
                reason,
              })}
              onDone={() => {
                setOpen(null);
                list.reload();
              }}
            >
              {!f.killSwitch && !f.enabled && (
                <label>
                  Share of people (%)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={rollout}
                    onChange={(e) => setRollout(Number(e.target.value))}
                  />
                </label>
              )}
            </ActionForm>
          ) : null
        }
      />
    </>
  );
}
