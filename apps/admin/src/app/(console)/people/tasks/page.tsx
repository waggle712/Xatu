'use client';

import type { RepeatRow } from '@xatu/shared';
import { Plus, Repeat } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useOrg } from '@/components/people/bits';
import { TaskBoard } from '@/components/people/task-bits';
import { TaskForm } from '@/components/people/task-form';
import { ConfirmAction } from '@/components/ui/confirm';
import { useFilters } from '@/components/ui/filters';
import { Badge, Button, Card, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay } from '@/lib/client/format';
import { EVERY } from '@/lib/client/labels';

export default function Tasks() {
  const router = useRouter();
  const { data: org } = useOrg();
  const { values } = useFilters(['departmentId']);
  const [form, setForm] = useState<'task' | 'repeat' | null>(null);
  const repeats = useData<RepeatRow[]>('people/repeats');
  const [stop, setStop] = useState<RepeatRow | null>(null);
  const active = repeats.data?.filter((r) => r.active) ?? [];
  return (
    <>
      <PageHeader
        title="Task management"
        lead="The tasks you give and review. Approving one gives its points, once."
        actions={
          <>
            <Button icon={Repeat} disabled={!org} onClick={() => setForm('repeat')}>
              Repeating task
            </Button>
            <Button variant="primary" icon={Plus} disabled={!org} onClick={() => setForm('task')}>
              Give a task
            </Button>
          </>
        }
      />
      <div className="stack loose">
        <div>
          <TaskBoard view="managed" empty="Give the first task to someone in your team." />
        </div>
        {active.length > 0 && (
          <Card title="Repeating tasks" note="Each makes a new task on its days." flush>
            <ul className="mini-list">
              {active.map((r) => (
                <li key={r.id}>
                  <div>
                    <span className="strong">{r.title}</span>
                    <p className="muted small">
                      {EVERY[r.every]}, for {r.assignee.name} in {r.department.name}
                    </p>
                  </div>
                  <div className="end row tight">
                    <Badge>Next {calendarDay(r.nextOn)}</Badge>
                    <Button size="sm" onClick={() => setStop(r)}>
                      Stop<span className="sr-only"> {r.title}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      {form && org && (
        <TaskForm
          org={org}
          repeat={form === 'repeat'}
          departmentId={values.departmentId}
          onClose={() => setForm(null)}
          onDone={(r) => {
            if (form === 'task') router.push(`/people/tasks/${r.id}`);
            else repeats.reload();
          }}
        />
      )}
      {stop && (
        <ConfirmAction
          title={`Stop “${stop.title}”`}
          lead="No new tasks are made from now on. Tasks already given stay."
          label="Stop repeating"
          danger
          path={`people/repeats/${stop.id}/stop`}
          body={(reason) => ({ reason })}
          done="Repeating task stopped"
          onClose={() => setStop(null)}
          onDone={repeats.reload}
        />
      )}
    </>
  );
}
