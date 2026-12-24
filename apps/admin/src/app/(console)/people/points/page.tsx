'use client';

import type { PointRow, PointsView } from '@xatu/shared';
import { Star } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ListView } from '@/components/list-view';
import { PersonSelect, reachOf, TextField, useOrg } from '@/components/people/bits';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { useFilters, withQuery } from '@/components/ui/filters';
import { Badge, Button, Card, Empty, Kpi, Notice, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { apiGet } from '@/lib/client/api';
import { count, day } from '@/lib/client/format';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export default function Points() {
  const me = useMe();
  const may = useMay();
  const manages = may('POST /admin/people/points/adjust');
  const { data: org } = useOrg();
  const { values: f, set } = useFilters(['employeeId']);
  // Their own points, or those of the person chosen; a super admin without a record chooses first.
  const path = f.employeeId || me?.employeeId ? withQuery('people/points', f) : null;
  const { data, error, reload } = useData<PointsView>(path);
  const [older, setOlder] = useState<{ items: PointRow[]; next: string | null } | null>(null);
  useEffect(() => setOlder(null), [data]);
  const [open, setOpen] = useState<'adjust' | PointRow | null>(null);
  const reach = reachOf(me, 'tasks.manage', org?.people ?? []);
  const others = (org?.people ?? []).filter(
    (p) => p.id !== me?.employeeId && (manages || reach.covers(p)),
  );
  const next = older ? older.next : (data?.nextCursor ?? null);
  const more = async () => {
    const page = await apiGet<PointsView>(`${withQuery('people/points', { ...f, cursor: next! })}`);
    setOlder({ items: [...(older?.items ?? []), ...page.items], next: page.nextCursor });
  };
  const own = !f.employeeId || f.employeeId === me?.employeeId;
  return (
    <>
      <PageHeader
        title="Performance and points"
        lead={
          own
            ? 'Every point you earned, and what for.'
            : data && `Every point ${data.employee.name} earned, and what for.`
        }
        actions={
          manages &&
          data &&
          !own && <Button onClick={() => setOpen('adjust')}>Correct points</Button>
        }
      />
      <div className="stack loose">
        {others.length > 0 && (
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <PersonSelect
              label="Person"
              value={f.employeeId}
              onChange={(employeeId) => set({ employeeId })}
              people={others}
              none={me?.employeeId ? 'Me' : 'Choose a person'}
            />
          </div>
        )}
        {!path ? (
          <Card>
            <Empty icon={Star} title="Choose a person">
              Their points and what each one was for appear here.
            </Empty>
          </Card>
        ) : (
          <>
            <div className="kpis">
              <Kpi label="This month" icon={Star} value={data ? count(data.thisMonth) : '…'} />
              <Kpi label="In total" value={data ? count(data.total) : '…'} />
            </div>
            <ListView<PointRow>
              items={[...(data?.items ?? []), ...(older?.items ?? [])]}
              state={error ? 'error' : data ? 'ready' : 'loading'}
              error={error}
              reload={reload}
              more={next ? () => void more() : null}
              caption="Points"
              rowKey={(p) => p.id}
              empty="No points yet"
              emptyIcon={Star}
              emptyNote="They come when a reviewer approves a task."
              columns={[
                {
                  label: 'What for',
                  cell: (p) => (
                    <>
                      {p.task ? (
                        <Link className="strong" href={`/people/tasks/${p.task.id}`}>
                          {p.task.code} {p.task.title}
                        </Link>
                      ) : (
                        <span className="strong">Correction</span>
                      )}
                      {p.kind !== 'award' && <div className="muted small">{p.reason}</div>}
                    </>
                  ),
                },
                { label: 'When', cell: (p) => day(p.at) },
                { label: 'By', wide: true, cell: (p) => p.byName ?? '—' },
                {
                  label: 'Points',
                  end: true,
                  cell: (p) => <span className="strong num">{signed(p.points)}</span>,
                },
                {
                  label: '',
                  end: true,
                  cell: (p) =>
                    p.reversed ? (
                      <Badge>Taken back</Badge>
                    ) : (
                      manages &&
                      !own &&
                      p.kind !== 'reversal' && (
                        <Button size="sm" onClick={() => setOpen(p)}>
                          Take back
                        </Button>
                      )
                    ),
                },
              ]}
            />
          </>
        )}
        <Notice>
          Points say thank you for good work. They have no cash value, and rewards for points are
          not open. Nobody can change their own points, and nothing is ever deleted: a correction is
          a new line.
        </Notice>
      </div>
      {open === 'adjust' && data && (
        <AdjustForm data={data} onClose={() => setOpen(null)} onDone={reload} />
      )}
      {open && open !== 'adjust' && (
        <ConfirmAction
          title={`Take back ${open.points} points`}
          lead={open.task ? `${open.task.code} ${open.task.title}` : open.reason}
          label="Take back"
          danger
          path={`people/points/${open.id}/reverse`}
          body={(reason) => ({ reason })}
          reasonHint="The person reads this too."
          done="Points taken back"
          onClose={() => setOpen(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function AdjustForm(props: { data: PointsView; onClose: () => void; onDone: () => void }) {
  const [points, setPoints] = useState('');
  const n = Number(points);
  return (
    <ConfirmAction
      title={`Correct the points of ${props.data.employee.name}`}
      lead={`They have ${count(props.data.total)} now.`}
      label="Save correction"
      path="people/points/adjust"
      body={(reason) =>
        !Number.isInteger(n) || n === 0 || Math.abs(n) > 500
          ? 'Enter a whole number from -500 to 500, not 0.'
          : { employeeId: props.data.employee.id, points: n, reason }
      }
      reasonHint="The person reads this too."
      done="Points corrected"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="Points to add"
        type="number"
        min={-500}
        top={500}
        value={points}
        hint="Use a minus to take some away, for example -10."
        onChange={setPoints}
        required
      />
    </ConfirmAction>
  );
}
