'use client';

import type { LeaderboardView } from '@xatu/shared';
import { EyeOff, Trophy } from 'lucide-react';
import { ListView } from '@/components/list-view';
import { useOrg } from '@/components/people/bits';
import { SelectField, useFilters, withQuery } from '@/components/ui/filters';
import {
  Avatar,
  Badge,
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeader,
  Segment,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, count, plural } from '@/lib/client/format';

const PERIOD = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'all', label: 'All time' },
] as const;

export default function Leaderboard() {
  const { values: f, set } = useFilters(['period', 'departmentId']);
  const { data: org } = useOrg();
  const { data, error, reload } = useData<LeaderboardView>(withQuery('people/leaderboard', f));
  const period = f.period || 'month';
  return (
    <>
      <PageHeader
        title="Leaderboard"
        lead="Points from approved work. It celebrates effort; it never decides on pay, promotion or a job."
      />
      <div className="toolbar">
        <Segment
          label="Period"
          value={period}
          onChange={(p) => set({ period: p === 'month' ? '' : p })}
          options={PERIOD}
        />
        <SelectField
          label="Department"
          value={f.departmentId}
          onChange={(departmentId) => set({ departmentId })}
          options={[
            ['', 'Everyone'],
            ...(org?.departments.filter((d) => d.active).map((d) => [d.id, d.name] as const) ?? []),
          ]}
        />
      </div>
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : !data.visible ? (
        <Card>
          <Empty icon={EyeOff} title="The leaderboard is not shown to you">
            HR settings decide who sees it. Your own points are always on your points page.
          </Empty>
        </Card>
      ) : data.rows.length === 0 ? (
        <Card>
          <Empty icon={Trophy} title="No points in this period yet">
            The first approved task starts the list.
          </Empty>
        </Card>
      ) : (
        <div className="stack loose">
          <div className="podium">
            {data.rows
              .filter((r) => r.rank <= 3)
              .slice(0, 3)
              .map((r) => (
                <div key={r.employee.id} className={r.isMe ? 'card is-me' : 'card'}>
                  <span className="place" aria-label={`Place ${r.rank}`}>
                    {r.rank}
                  </span>
                  <Avatar name={r.employee.name} src={r.employee.photoUrl} lg />
                  <div>
                    <p className="strong">{r.employee.name}</p>
                    <p className="small">{plural(r.points, 'point')}</p>
                  </div>
                </div>
              ))}
          </div>
          <ListView
            items={data.rows}
            state="ready"
            error=""
            reload={reload}
            more={null}
            caption="Leaderboard"
            rowKey={(r) => r.employee.id}
            empty=""
            columns={[
              { label: 'Place', cell: (r) => <span className="num">{r.rank}</span> },
              {
                label: 'Person',
                cell: (r) => (
                  <Who
                    photo={<Avatar name={r.employee.name} src={r.employee.photoUrl} />}
                    title={
                      <>
                        {r.employee.name} {r.isMe && <Badge tone="info">You</Badge>}
                      </>
                    }
                    sub={r.employee.department}
                    href={`/people/employees/${r.employee.id}`}
                  />
                ),
              },
              { label: 'Approved tasks', end: true, cell: (r) => count(r.tasks) },
              {
                label: 'Points',
                end: true,
                cell: (r) => <span className="strong num">{count(r.points)}</span>,
              },
            ]}
          />
          <p className="muted small">
            {data.from && `Counted since ${calendarDay(data.from, true)}. `}
            The same points mean the same place. Approved leave is never counted against anyone:
            only finished work adds points, and nothing is taken away for days off.
          </p>
        </div>
      )}
    </>
  );
}
