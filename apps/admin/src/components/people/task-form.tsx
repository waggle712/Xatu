'use client';

import {
  type EmployeeCard,
  type FileRef,
  type OrgView,
  type PeopleSettingsView,
  REPEAT_EVERY,
  TASK_DIFFICULTIES,
  TASK_PRIORITIES,
  type TaskDetail,
  type TaskList,
  todayIst,
} from '@xatu/shared';
import { useState } from 'react';
import { DIFFICULTY, EVERY, statusLabel } from '@/lib/client/labels';
import { useMe } from '../staff-context';
import { ConfirmAction } from '../ui/confirm';
import { DateField, SelectField } from '../ui/filters';
import { useData } from '../use-list';
import {
  CheckField,
  FilePicker,
  ManyField,
  nearestFirst,
  orNull,
  PersonSelect,
  reachOf,
  TextField,
} from './bits';

const belongs = (p: EmployeeCard, departmentId: string) =>
  p.department?.id === departmentId || p.extraDepartments.some((d) => d.id === departmentId);

/** Gives a task, changes one, or sets up one that comes back by itself. */
export function TaskForm(props: {
  org: OrgView;
  task?: TaskDetail;
  repeat?: boolean;
  departmentId?: string;
  onClose: () => void;
  onDone: (r: { id: string }) => void;
}) {
  const { org, task: t, repeat } = props;
  const { data: settings } = useData<PeopleSettingsView>('people/settings', { live: false });
  const [f, setF] = useState({
    title: t?.title ?? '',
    about: t?.about ?? '',
    acceptance: t?.acceptance ?? '',
    departmentId: t?.department.id ?? props.departmentId ?? '',
    assigneeId: t?.assignee?.id ?? '',
    priority: t?.priority ?? 'medium',
    difficulty: t?.difficulty ?? 'normal',
    points: '',
    estimateHours: t?.estimateHours?.toString() ?? '',
    startOn: t?.startOn ?? '',
    dueOn: t?.dueOn ?? '',
    every: 'weekly',
    firstOn: todayIst(),
    dueInDays: '2',
  });
  const [files, setFiles] = useState<FileRef[]>(t?.files ?? []);
  const [dependsOn, setDependsOn] = useState<string[]>(t?.dependsOn.map((d) => d.id) ?? []);
  const [draft, setDraft] = useState(t?.status === 'draft');
  const set = (change: Partial<typeof f>) => setF((old) => ({ ...old, ...change }));
  const open = useData<TaskList>(
    !repeat && f.departmentId
      ? `people/tasks?view=managed&tab=all&departmentId=${f.departmentId}`
      : null,
    { live: false },
  );
  const others = [
    ...(t?.dependsOn ?? []),
    ...(open.data?.items ?? []).filter(
      (x) =>
        x.id !== t?.id &&
        !['approved', 'completed', 'cancelled'].includes(x.status) &&
        !t?.dependsOn.some((d) => d.id === x.id),
    ),
  ].slice(0, 20);
  const usual = settings?.points[f.difficulty as keyof typeof settings.points];
  const department = org.departments.find((d) => d.id === f.departmentId);
  const me = useMe();
  const reach = reachOf(me, 'tasks.manage', org.people);
  const mine = org.people.filter((p) => reach.covers(p) || p.id === t?.assignee?.id);
  const fits = (p: EmployeeCard, d: typeof department) =>
    !d || (reach.all && !d.membersOnly) || belongs(p, d.id);
  const people = nearestFirst(mine, f.departmentId).filter((p) => fits(p, department));
  const isNew = !t;
  return (
    <ConfirmAction<{ id: string }>
      wide
      title={repeat ? 'Set up a repeating task' : t ? `Change ${t.code}` : 'Give a task'}
      lead={repeat ? 'A new task is made on each of its days, for the same person.' : undefined}
      label={repeat ? 'Set up' : t ? 'Save changes' : draft ? 'Save draft' : 'Give task'}
      path={repeat ? 'people/repeats' : t ? `people/tasks/${t.id}` : 'people/tasks'}
      minReason={0}
      done={repeat ? 'Repeating task set up' : t ? 'Saved' : draft ? 'Draft saved' : 'Task given'}
      body={() => {
        if (!f.departmentId) return 'Choose the department.';
        if (!f.assigneeId && (repeat || !draft)) return 'Choose who does it.';
        const points =
          f.points.trim() === ''
            ? t && f.difficulty === t.difficulty
              ? t.points
              : null
            : Number(f.points);
        if (points !== null && (!Number.isInteger(points) || points < 0 || points > 500))
          return 'Points are a whole number from 0 to 500.';
        const base = {
          title: f.title.trim(),
          about: orNull(f.about),
          acceptance: orNull(f.acceptance),
          departmentId: f.departmentId,
          assigneeId: f.assigneeId || null,
          priority: f.priority,
          difficulty: f.difficulty,
          points,
          estimateHours: f.estimateHours ? Number(f.estimateHours) : null,
        };
        if (repeat)
          return { ...base, every: f.every, firstOn: f.firstOn, dueInDays: Number(f.dueInDays) };
        return {
          ...base,
          startOn: f.startOn || null,
          dueOn: f.dueOn || null,
          dependsOnIds: dependsOn,
          fileIds: files.map((x) => x.id),
          draft,
        };
      }}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <TextField
          label="Title"
          wide
          required
          max={160}
          value={f.title}
          onChange={(title) => set({ title })}
        />
        <SelectField
          label="Department"
          value={f.departmentId}
          onChange={(departmentId) => {
            const who = mine.find((p) => p.id === f.assigneeId);
            const stays =
              who &&
              fits(
                who,
                org.departments.find((d) => d.id === departmentId),
              );
            set({ departmentId, assigneeId: stays ? who.id : '' });
          }}
          options={[
            ['', 'Choose a department'],
            ...org.departments
              .filter(
                (d) =>
                  (d.active && (reach.inDepartment(d.id) || mine.some((p) => belongs(p, d.id)))) ||
                  d.id === f.departmentId,
              )
              .map((d) => [d.id, d.name] as const),
          ]}
        />
        <PersonSelect
          label="Who does it"
          value={f.assigneeId}
          onChange={(assigneeId) =>
            set({
              assigneeId,
              departmentId:
                f.departmentId ||
                (org.people.find((p) => p.id === assigneeId)?.department?.id ?? ''),
            })
          }
          people={people}
          none={draft ? 'Decide later' : 'Choose a person'}
          hint={department?.membersOnly && 'Only people of this department can get its tasks.'}
        />
        <TextField
          label="What to do"
          area
          max={5000}
          value={f.about}
          onChange={(about) => set({ about })}
        />
        <TextField
          label="Finished when"
          area
          max={3000}
          value={f.acceptance}
          hint="What the reviewer will look for. Clear words here save a second round."
          onChange={(acceptance) => set({ acceptance })}
        />
        <SelectField
          label="Priority"
          value={f.priority}
          onChange={(v) => set({ priority: v as typeof f.priority })}
          options={TASK_PRIORITIES.map((p) => [p, statusLabel('priority', p).label] as const)}
        />
        <SelectField
          label="Difficulty"
          value={f.difficulty}
          onChange={(v) => set({ difficulty: v as typeof f.difficulty })}
          options={TASK_DIFFICULTIES.map((d) => [d, DIFFICULTY[d]!] as const)}
        />
        <TextField
          label="Points"
          type="number"
          min={0}
          top={500}
          value={f.points}
          placeholder={
            t && f.difficulty === t.difficulty
              ? String(t.points)
              : usual !== undefined
                ? String(usual)
                : ''
          }
          hint="Empty: the usual points of this difficulty. Given only after the work is approved."
          onChange={(points) => set({ points })}
        />
        <TextField
          label="Estimated hours"
          type="number"
          min={0.5}
          top={999}
          step={0.5}
          value={f.estimateHours}
          onChange={(estimateHours) => set({ estimateHours })}
        />
        {repeat ? (
          <>
            <SelectField
              label="How often"
              value={f.every}
              onChange={(every) => set({ every })}
              options={REPEAT_EVERY.map((e) => [e, EVERY[e]!] as const)}
            />
            <DateField
              label="First time"
              value={f.firstOn}
              min={todayIst()}
              onChange={(firstOn) => set({ firstOn })}
            />
            <TextField
              label="Days to finish it"
              type="number"
              min={0}
              top={60}
              value={f.dueInDays}
              hint="0 means the same day."
              onChange={(dueInDays) => set({ dueInDays })}
            />
          </>
        ) : (
          <>
            <DateField label="Start" value={f.startOn} onChange={(startOn) => set({ startOn })} />
            <DateField
              label="Deadline"
              value={f.dueOn}
              {...(f.startOn ? { min: f.startOn } : {})}
              onChange={(dueOn) => set({ dueOn })}
            />
            {others.length > 0 && (
              <ManyField
                label="Can start only after"
                empty=""
                options={others.map((o) => ({ id: o.id, name: `${o.code} ${o.title}` }))}
                value={dependsOn}
                onChange={setDependsOn}
              />
            )}
            <FilePicker label="Add a file" files={files} onChange={setFiles} max={10} />
            {(isNew || t.status === 'draft') && (
              <div className="all">
                <CheckField checked={draft} onChange={setDraft}>
                  Keep it as a draft for now
                </CheckField>
              </div>
            )}
          </>
        )}
      </div>
    </ConfirmAction>
  );
}
