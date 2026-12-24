'use client';

import type { ChecklistView } from '@xatu/shared';
import { useState } from 'react';
import { calendarDay, day } from '@/lib/client/format';
import { ConfirmAction } from '../ui/confirm';
import { Badge, Button, Card } from '../ui/primitives';
import { Progress, usePost } from './bits';

/** Joining and leaving, step by step. */
export function Checklists({ lists, onDone }: { lists: ChecklistView[]; onDone: () => void }) {
  const [finish, setFinish] = useState<ChecklistView | null>(null);
  const { post, busy } = usePost();
  return (
    <div className="grid cols-2 top">
      {lists.map((l) => {
        const done = l.steps.filter((s) => s.doneAt).length;
        const leaving = l.kind === 'offboarding';
        return (
          <Card
            key={l.id}
            title={l.employee.name}
            note={
              l.finishedAt
                ? `Finished ${day(l.finishedAt)}`
                : leaving
                  ? `Last day ${l.lastDay ? calendarDay(l.lastDay, true) : 'not chosen'}`
                  : 'Joining'
            }
            action={
              l.finishedAt ? (
                <Badge tone="good">Finished</Badge>
              ) : (
                <Progress value={Math.round((done / Math.max(1, l.steps.length)) * 100)} />
              )
            }
          >
            <div className="stack">
              <ul className="steps">
                {l.steps.map((s) => {
                  const path = `people/checklists/${l.id}/steps/${s.id}`;
                  return (
                    <li key={s.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={!!s.doneAt}
                          disabled={!!l.finishedAt || busy === path}
                          onChange={(e) =>
                            void post(path, { done: e.target.checked }, undefined, onDone)
                          }
                        />
                        <span>
                          <span className="t">{s.title}</span>
                          {s.doneAt && (
                            <span className="muted small" style={{ display: 'block' }}>
                              {s.doneByName && `${s.doneByName}, `}
                              {day(s.doneAt)}
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {!l.finishedAt && (
                <div>
                  <Button disabled={done < l.steps.length} onClick={() => setFinish(l)}>
                    {leaving ? 'Finish offboarding' : 'Finish onboarding'}
                  </Button>
                </div>
              )}
            </div>
          </Card>
        );
      })}
      {finish && (
        <ConfirmAction
          title={`Finish for ${finish.employee.name}`}
          lead={
            finish.kind === 'offboarding'
              ? 'Their status becomes Resigned. Sign-in and permissions end at once; the record, tasks and points stay.'
              : 'The list moves to the finished ones.'
          }
          label="Finish"
          danger={finish.kind === 'offboarding'}
          path={`people/checklists/${finish.id}/finish`}
          body={(reason) => ({ reason })}
          done="Finished"
          onClose={() => setFinish(null)}
          onDone={onDone}
        />
      )}
    </div>
  );
}
