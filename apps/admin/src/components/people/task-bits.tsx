'use client';

import { TASK_TABS, type TaskList, type TaskRow, type TaskTab, todayIst } from '@xatu/shared';
import { ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useEffect, useState } from 'react';
import { ListView } from '../list-view';
import { SearchField, SelectField, useFilters, withQuery } from '../ui/filters';
import { Badge, Status, Tabs } from '../ui/primitives';
import { useData } from '../use-list';
import { apiGet } from '@/lib/client/api';
import { calendarDay, plural } from '@/lib/client/format';
import { PersonSelect, Progress, useOrg } from './bits';

export const TAB_NAMES: Record<TaskTab, string> = {
  all: 'All',
  todo: 'To do',
  doing: 'In progress',
  review: 'Under review',
  done: 'Completed',
  overdue: 'Overdue',
};

export function Due({ task: t }: { task: TaskRow }) {
  if (!t.dueOn) return <span className="muted">No deadline</span>;
  if (t.overdue) return <Badge tone="bad">Was due {calendarDay(t.dueOn)}</Badge>;
  return <>{t.dueOn === todayIst() ? 'Today' : calendarDay(t.dueOn)}</>;
}
export const taskPoints = (t: TaskRow) => plural(t.points, 'point');

/** One line of a task inside a card. */
export function TaskMini({ task: t }: { task: TaskRow }) {
  return (
    <li>
      <div>
        <Link className="row-link strong" href={`/people/tasks/${t.id}`}>
          {t.title}
        </Link>
        <p className="muted small">
          {t.code}, {t.department.name}, {taskPoints(t)}
        </p>
      </div>
      <div className="end stack tight">
        <Status kind="task" value={t.status} />
        <span className="small">
          <Due task={t} />
        </span>
      </div>
    </li>
  );
}

/** The same list for one's own tasks and for the ones someone gives and reviews. */
export function TaskBoard(props: {
  view: 'mine' | 'managed';
  /** Changes when a task was added here. */
  version?: number;
  empty: ReactNode;
}) {
  const managed = props.view === 'managed';
  const { values: f, set } = useFilters(['tab', 'q', 'departmentId', 'assigneeId']);
  const tab = (f.tab in TASK_TABS ? f.tab : 'all') as TaskTab;
  const { data: org } = useOrg();
  const path = withQuery('people/tasks', { view: props.view, ...f, tab });
  const { data, error, reload } = useData<TaskList>(path);
  const [older, setOlder] = useState<{ items: TaskRow[]; next: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => setOlder(null), [path, data]);
  useEffect(() => {
    if (props.version) reload();
    // Only a new version asks again; `reload` is a new function on every render.
  }, [props.version]);
  const next = older ? older.next : (data?.nextCursor ?? null);
  const more = async () => {
    setLoading(true);
    try {
      const page = await apiGet<TaskList>(`${path}&cursor=${next}`);
      setOlder({ items: [...(older?.items ?? []), ...page.items], next: page.nextCursor });
    } finally {
      setLoading(false);
    }
  };
  // While another tab loads, its counts stay readable.
  const [counts, setCounts] = useState<TaskList['counts'] | null>(null);
  useEffect(() => {
    if (data) setCounts(data.counts);
  }, [data]);
  const any = f.q !== '' || f.departmentId !== '' || f.assigneeId !== '' || tab !== 'all';
  return (
    <>
      <Tabs
        label="Show"
        value={tab}
        onChange={(t) => set({ tab: t === 'all' ? '' : t })}
        tabs={(Object.keys(TASK_TABS) as TaskTab[]).map((t) => ({
          value: t,
          label: TAB_NAMES[t],
          n: counts?.[t],
        }))}
      />
      <div className="toolbar">
        <SearchField
          label="Search"
          placeholder={managed ? 'Title, number or person' : 'Title or number'}
          value={f.q}
          onChange={(q) => set({ q })}
        />
        {managed && org && (
          <>
            <SelectField
              label="Department"
              value={f.departmentId}
              onChange={(departmentId) => set({ departmentId })}
              options={[
                ['', 'All departments'],
                ...org.departments.map((d) => [d.id, d.name] as const),
              ]}
            />
            <PersonSelect
              label="Person"
              value={f.assigneeId}
              onChange={(assigneeId) => set({ assigneeId })}
              people={org.people}
              none="Everyone"
            />
          </>
        )}
      </div>
      <ListView<TaskRow>
        items={[...(data?.items ?? []), ...(older?.items ?? [])]}
        state={error ? 'error' : !data || loading ? 'loading' : 'ready'}
        error={error}
        reload={reload}
        more={next ? () => void more() : null}
        caption="Tasks"
        rowKey={(t) => t.id}
        empty={any ? 'No task here' : 'No tasks yet'}
        emptyIcon={ClipboardList}
        emptyNote={any ? 'Try another tab or fewer filters.' : props.empty}
        columns={[
          {
            label: 'Task',
            cell: (t) => (
              <>
                <Link className="row-link strong" href={`/people/tasks/${t.id}`}>
                  {t.title}
                </Link>
                <div className="muted small">
                  {t.code}, {t.department.name}
                </div>
              </>
            ),
          },
          ...(managed
            ? [
                {
                  label: 'Who',
                  cell: (t: TaskRow) =>
                    t.assignee?.name ?? <span className="muted">Nobody yet</span>,
                },
              ]
            : []),
          {
            label: 'Priority',
            wide: true,
            cell: (t) => <Status kind="priority" value={t.priority} />,
          },
          { label: 'Due', cell: (t) => <Due task={t} /> },
          { label: 'Progress', wide: true, cell: (t) => <Progress value={t.progress} /> },
          { label: 'Points', end: true, cell: (t) => t.points },
          { label: 'Status', cell: (t) => <Status kind="task" value={t.status} /> },
        ]}
      />
    </>
  );
}
