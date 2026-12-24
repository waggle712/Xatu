'use client';

import { TASK_TABS, type TaskTab, type WorkspaceView } from '@xatu/shared';
import { ClipboardList, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Person, useOrg } from '@/components/people/bits';
import { DepartmentForm } from '@/components/people/department-form';
import { TAB_NAMES } from '@/components/people/task-bits';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
import { BarList } from '@/components/ui/charts';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Kpi,
  LinkButton,
  Loading,
  PageHeader,
  Timeline,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, count, plural } from '@/lib/client/format';
import { statusLabel } from '@/lib/client/labels';

const SHOWN = (Object.keys(TASK_TABS) as TaskTab[]).filter((t) => t !== 'all');

export default function Department() {
  const { id } = useParams<{ id: string }>();
  const { data: d, error, reload } = useData<WorkspaceView>(`people/departments/${id}`);
  const org = useOrg();
  const mayChange = useMay()('POST /admin/people/departments/:id');
  const [edit, setEdit] = useState(false);
  useCrumb(d?.department.name);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!d) return <Loading tall />;
  const { department, members, work } = d;
  const record = org.data?.departments.find((x) => x.id === id);
  return (
    <>
      <PageHeader
        title={department.name}
        lead={department.about}
        badges={record && !record.active && <Badge>Closed</Badge>}
        actions={
          <>
            {mayChange && record && (
              <Button icon={Pencil} onClick={() => setEdit(true)}>
                Change department
              </Button>
            )}
            {work && (
              <LinkButton
                href={`/people/tasks?departmentId=${id}`}
                variant="primary"
                icon={ClipboardList}
              >
                Open its tasks
              </LinkButton>
            )}
          </>
        }
      />
      <div className="stack loose">
        {work && (
          <div className="kpis">
            {SHOWN.map((t) => (
              <Kpi
                key={t}
                label={TAB_NAMES[t]}
                value={count(work.counts[t])}
                href={`/people/tasks?departmentId=${id}&tab=${t}`}
                alert={(t === 'overdue' || t === 'review') && work.counts[t] > 0}
              />
            ))}
            <Kpi label="Points this month" value={count(work.pointsThisMonth)} />
          </div>
        )}
        <div className="grid main-side">
          <Card
            title="People"
            note={`${plural(members.length, 'person', 'people')}, ${
              department.headName ? `led by ${department.headName}` : 'no head chosen yet'
            }`}
            flush
          >
            {members.length === 0 ? (
              <Empty small icon={ClipboardList} title="Nobody works here yet">
                Choose this department in an employee’s details.
              </Empty>
            ) : (
              <ul className="mini-list">
                {members.map((m) => (
                  <li key={m.id}>
                    <Person person={m} />
                    {m.department?.id !== id && <Badge>Also works here</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="side-col stack loose">
            {work ? (
              <>
                {work.byStage.length > 0 && (
                  <Card title="Work in progress by step">
                    <BarList
                      rows={work.byStage.map((s) => ({
                        key: s.stage,
                        name: s.stage,
                        value: s.tasks,
                        text: count(s.tasks),
                      }))}
                    />
                  </Card>
                )}
                <Card title="What happened last">
                  {work.recent.length === 0 ? (
                    <p className="muted">Nothing yet.</p>
                  ) : (
                    <Timeline
                      items={work.recent.map((r) => ({
                        key: r.id,
                        title: (
                          <Link href={`/people/tasks/${r.taskId}`}>
                            {r.code} {r.title}
                          </Link>
                        ),
                        sub: `${r.to ? statusLabel('task', r.to).label : 'Added'}${
                          r.byName ? ` by ${r.byName}` : ''
                        }, ${ago(r.at)}`,
                      }))}
                    />
                  )}
                </Card>
              </>
            ) : (
              department.stages.length > 0 && (
                <Card title="Steps of its work">
                  <Timeline items={department.stages.map((s) => ({ key: s, title: s }))} />
                </Card>
              )
            )}
          </div>
        </div>
      </div>
      {edit && org.data && record && (
        <DepartmentForm
          org={org.data}
          department={record}
          onClose={() => setEdit(false)}
          onDone={() => {
            reload();
            org.reload();
          }}
        />
      )}
    </>
  );
}
