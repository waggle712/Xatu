import { Injectable } from '@nestjs/common';
import {
  addDays,
  hasLeft,
  MOVE_NEEDS_NOTE,
  OPEN_TASKS,
  type repeatInputSchema,
  type RepeatRow,
  TASK_MOVES,
  TASK_TABS,
  type TaskDetail,
  type TaskInput,
  type TaskList,
  type TaskRow,
  type taskSearchSchema,
  type TaskStatus,
  type TaskTab,
  todayIst,
} from '@xatu/shared';
import type { z } from 'zod';
import type { Employee, Prisma, Task, TaskRepeat } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { NoticesService, type Tell } from './notices.service.js';
import { PointsService } from './points.service.js';
import { isEmpty, type Scope, ScopeService } from './scope.service.js';
import { conflict, dayDate, isoDay, isoDayOr, missing, named, type Tx } from './shared.js';

const PAGE = 40;
const DONE: readonly TaskStatus[] = ['approved', 'completed', 'cancelled'];
/** Once handed in, the task stays as it was agreed. */
const EDITABLE: readonly TaskStatus[] = ['draft', ...OPEN_TASKS];
const rowInclude = {
  department: named,
  assignee: { select: { id: true, name: true, userId: true } },
} as const satisfies Prisma.TaskInclude;
type Row = Prisma.TaskGetPayload<{ include: typeof rowInclude }>;

const overdue = (t: { status: TaskStatus; dueOn: Date | null }, today = todayIst()) =>
  !!t.dueOn && isoDay(t.dueOn) < today && (OPEN_TASKS as readonly string[]).includes(t.status);
const row = (t: Row): TaskRow => ({
  id: t.id,
  code: t.code,
  title: t.title,
  status: t.status,
  priority: t.priority,
  difficulty: t.difficulty,
  points: t.points,
  progress: t.progress,
  stage: t.stage,
  startOn: isoDayOr(t.startOn),
  dueOn: isoDayOr(t.dueOn),
  overdue: overdue(t),
  department: t.department,
  assignee: t.assignee && { id: t.assignee.id, name: t.assignee.name },
  updatedAt: t.updatedAt.toISOString(),
});

function tabWhere(tab: TaskTab): Prisma.TaskWhereInput {
  const s = TASK_TABS[tab];
  return {
    ...(s ? { status: { in: [...s] } } : {}),
    ...(tab === 'overdue' ? { dueOn: { lt: dayDate(todayIst()) } } : {}),
  };
}

/** The next day a repeating task is due to start. Months keep the day (at most the 28th). */
export function nextRepeat(day: string, every: TaskRepeat['every']): string {
  if (every !== 'monthly') return addDays(day, every === 'daily' ? 1 : 7);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
}

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly notices: NoticesService,
    private readonly points: PointsService,
    private readonly files: FilesService,
    private readonly rows: AdminRowsService,
    private readonly staff: StaffService,
  ) {}

  /** Tasks this person gives and reviews. */
  managed(by: Person, s: Scope): Prisma.TaskWhereInput {
    if (s.all) return {};
    if (isEmpty(s)) return { id: { in: [] } };
    return {
      OR: [
        { departmentId: { in: s.departments } },
        { assigneeId: { in: s.team } },
        // A draft for nobody yet is still its writer's.
        { createdById: by.userId, assigneeId: null },
      ],
    };
  }

  private manages(by: Person, s: Scope, t: Task): boolean {
    return (
      s.all ||
      s.departments.includes(t.departmentId) ||
      (!!t.assigneeId && s.team.includes(t.assigneeId)) ||
      (!isEmpty(s) && !t.assigneeId && t.createdById === by.userId)
    );
  }

  /** A task someone else gave you stays as they gave it, also for a department head. */
  private shapes(by: Person, t: Task, isMine: boolean, manages: boolean): boolean {
    return manages && (!isMine || t.createdById === by.userId || by.role === 'super_admin');
  }

  /** Nobody reviews or approves their own work, whatever their role. */
  private moves(by: Person, t: Task, isMine: boolean, manages: boolean): TaskStatus[] {
    return (Object.entries(TASK_MOVES[t.status]) as [TaskStatus, string][]).flatMap(([to, who]) => {
      if (who === 'assignee') return isMine ? [to] : [];
      if (!this.shapes(by, t, isMine, manages)) return [];
      return isMine && to !== 'assigned' && to !== 'cancelled' ? [] : [to];
    });
  }

  private async open(tx: Tx, by: Person, id: string) {
    const t = await tx.task.findUnique({ where: { id }, include: rowInclude });
    const scope = await this.scopes.of(by, 'tasks.manage');
    const isMine = !!t?.assigneeId && t.assigneeId === by.employeeId && t.status !== 'draft';
    const manages = !!t && this.manages(by, scope, t);
    // The same answer for "not there" and "not yours".
    if (!t || (!isMine && !manages)) throw missing('task');
    return { t, scope, isMine, manages };
  }

  // ───────────────────────────── Reading ─────────────────────────────

  async list(by: Person, q: z.output<typeof taskSearchSchema>): Promise<TaskList> {
    const base: Prisma.TaskWhereInput =
      q.view === 'mine'
        ? {
            assigneeId: by.employeeId ?? '00000000-0000-0000-0000-000000000000',
            status: { not: 'draft' },
          }
        : this.managed(by, await this.scopes.of(by, 'tasks.manage'));
    const and: Prisma.TaskWhereInput[] = [base];
    if (q.departmentId) and.push({ departmentId: q.departmentId });
    if (q.assigneeId && q.view === 'managed') and.push({ assigneeId: q.assigneeId });
    if (q.q) {
      const has = { contains: q.q, mode: 'insensitive' } as const;
      and.push({ OR: [{ title: has }, { code: has }, { assignee: { name: has } }] });
    }
    const [found, counts] = await Promise.all([
      this.prisma.task.findMany({
        where: { AND: [...and, tabWhere(q.tab)] },
        include: rowInclude,
        // What is due first comes first; finished work the newest first.
        orderBy:
          q.tab === 'done' || q.tab === 'all'
            ? [{ id: 'desc' }]
            : [{ dueOn: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
        take: PAGE + 1,
        ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      }),
      this.counts({ AND: and }),
    ]);
    const items = found.slice(0, PAGE);
    return {
      items: items.map(row),
      counts,
      nextCursor: found.length > PAGE ? items.at(-1)!.id : null,
    };
  }

  async counts(where: Prisma.TaskWhereInput): Promise<Record<TaskTab, number>> {
    const [groups, late] = await Promise.all([
      this.prisma.task.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.task.count({ where: { AND: [where, tabWhere('overdue')] } }),
    ]);
    const of = (tab: TaskTab) =>
      groups
        .filter((g) => (TASK_TABS[tab] as readonly string[] | null)?.includes(g.status) ?? true)
        .reduce((a, g) => a + g._count._all, 0);
    return {
      all: of('all'),
      todo: of('todo'),
      doing: of('doing'),
      review: of('review'),
      done: of('done'),
      overdue: late,
    };
  }

  /** The next things to do, soonest deadline first. */
  async next(employeeId: string, take: number): Promise<TaskRow[]> {
    const rows = await this.prisma.task.findMany({
      where: { assigneeId: employeeId, status: { in: [...OPEN_TASKS] } },
      include: rowInclude,
      orderBy: [{ dueOn: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      take,
    });
    return rows.map(row);
  }

  async one(by: Person, id: string): Promise<TaskDetail> {
    const { t, isMine, manages } = await this.open(this.prisma, by, id);
    const [dept, more] = await Promise.all([
      this.prisma.department.findUniqueOrThrow({
        where: { id: t.departmentId },
        select: { stages: true },
      }),
      this.prisma.task.findUniqueOrThrow({
        where: { id },
        select: {
          dependsOn: {
            select: { dependsOn: { select: { id: true, code: true, title: true, status: true } } },
          },
          files: { select: { id: true, name: true, bytes: true }, orderBy: { id: 'asc' } },
          events: { orderBy: { id: 'desc' }, take: 200 },
        },
      }),
    ]);
    const names = await this.rows.staffNames([
      t.createdById,
      t.approvedById,
      ...more.events.map((e) => e.byId),
    ]);
    return {
      ...row(t),
      about: t.about,
      acceptance: t.acceptance,
      estimateHours: t.estimateHours?.toNumber() ?? null,
      createdByName: names.get(t.createdById) ?? null,
      createdAt: t.createdAt.toISOString(),
      approvedAt: t.approvedAt?.toISOString() ?? null,
      approvedByName: t.approvedById ? (names.get(t.approvedById) ?? null) : null,
      stages: dept.stages,
      dependsOn: more.dependsOn.map((d) => d.dependsOn),
      files: more.files,
      events: more.events.map((e) => ({
        id: e.id,
        kind: e.kind as TaskDetail['events'][number]['kind'],
        from: e.from,
        to: e.to,
        text: e.text,
        byName: e.byId ? (names.get(e.byId) ?? null) : 'Repeats by itself',
        at: e.createdAt.toISOString(),
      })),
      may: {
        moves: this.moves(by, t, isMine, manages),
        edit: this.shapes(by, t, isMine, manages) && EDITABLE.includes(t.status),
        progress: isMine && (t.status === 'in_progress' || t.status === 'accepted'),
      },
    };
  }

  /** Whether someone may see a task (for its files). */
  async visible(by: Person, taskId: string): Promise<boolean> {
    return this.open(this.prisma, by, taskId).then(
      () => true,
      () => false,
    );
  }

  // ───────────────────────────── Giving ─────────────────────────────

  /** The department and person must be ones this manager may give work to. */
  private async checkPlace(
    tx: Tx,
    by: Person,
    scope: Scope,
    input: { departmentId: string; assigneeId: string | null },
  ): Promise<Employee | null> {
    const dept = await tx.department.findUnique({ where: { id: input.departmentId } });
    if (!dept?.active) throw missing('department');
    const inDept = scope.all || scope.departments.includes(dept.id);
    if (!input.assigneeId) {
      if (!inDept && scope.team.length === 0) throw forbidden();
      return null;
    }
    const e = await tx.employee.findUnique({
      where: { id: input.assigneeId },
      include: { extraDepartments: true },
    });
    if (!e || hasLeft(e.status)) throw missing('employee');
    const belongs =
      e.departmentId === dept.id || e.extraDepartments.some((d) => d.departmentId === dept.id);
    if (dept.membersOnly && !belongs)
      throw conflict(
        'members_only',
        `${dept.name} tasks go only to people who belong to ${dept.name}.`,
      );
    const allowed = scope.all || (belongs && (inDept || scope.team.includes(e.id)));
    if (!allowed)
      throw forbidden(
        'You can give tasks to people in your department or team, for their department.',
      );
    return e;
  }

  private async pointsFor(
    tx: Tx,
    by: Person,
    input: { points: number | null; difficulty: Task['difficulty']; assigneeId: string | null },
  ) {
    const usual = (
      await tx.pointRule.findUniqueOrThrow({ where: { difficulty: input.difficulty } })
    ).points;
    if (input.points === null || input.points === usual) return usual;
    if (input.assigneeId && input.assigneeId === by.employeeId)
      throw forbidden("You can't choose the points of your own task. Leave the usual ones.");
    return input.points;
  }

  private async setDependencies(tx: Tx, taskId: string, ids: string[], by: Person, scope: Scope) {
    await tx.taskDependency.deleteMany({ where: { taskId } });
    if (ids.length === 0) return;
    const found = await tx.task.count({
      where: { AND: [{ id: { in: ids } }, this.managed(by, scope)] },
    });
    if (found !== new Set(ids).size) throw missing('task');
    const circle = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE need AS (
        SELECT unnest(${ids}::uuid[]) AS id
        UNION SELECT d.depends_on_id FROM task_dependencies d JOIN need n ON d.task_id = n.id)
      SELECT id::text FROM need WHERE id = ${taskId}::uuid`;
    if (circle.length > 0) throw conflict('circle', 'Those tasks already wait for this one.');
    await tx.taskDependency.createMany({
      data: ids.map((dependsOnId) => ({ taskId, dependsOnId })),
    });
  }

  private async code(tx: Tx): Promise<string> {
    const [seq] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('task_code_seq') AS n`;
    return `VAR-TASK-${String(seq!.n).padStart(4, '0')}`;
  }

  create(by: Person, input: TaskInput): Promise<{ id: string; code: string }> {
    return this.notices.change(by.userId, async (tx, tell) => {
      const scope = await this.scopes.of(by, 'tasks.manage');
      const assignee = await this.checkPlace(tx, by, scope, input);
      await this.files.takeTx(tx, by.userId, input.fileIds);
      const t = await tx.task.create({
        data: {
          code: await this.code(tx),
          ...this.fields(input),
          points: await this.pointsFor(tx, by, input),
          status: input.draft ? 'draft' : 'assigned',
          createdById: by.userId,
          events: { create: { kind: 'created', byId: by.userId } },
          files: { connect: input.fileIds.map((id) => ({ id })) },
        },
      });
      await this.setDependencies(tx, t.id, input.dependsOnIds, by, scope);
      if (!input.draft) this.tellAssigned(tell, t, assignee);
      return { id: t.id, code: t.code };
    });
  }

  private fields(input: Omit<TaskInput, 'dependsOnIds' | 'fileIds' | 'draft'>) {
    return {
      title: input.title,
      about: input.about,
      acceptance: input.acceptance,
      departmentId: input.departmentId,
      assigneeId: input.assigneeId,
      priority: input.priority,
      difficulty: input.difficulty,
      estimateHours: input.estimateHours,
      startOn: input.startOn ? dayDate(input.startOn) : null,
      dueOn: input.dueOn ? dayDate(input.dueOn) : null,
    };
  }

  private tellAssigned(tell: Tell, t: Task, assignee: { userId: string | null } | null) {
    tell(assignee?.userId, {
      kind: 'task',
      title: `New task: ${t.title}`,
      body: t.dueOn ? `${t.code}, due ${isoDay(t.dueOn)}` : t.code,
      href: `/people/tasks/${t.id}`,
    });
  }

  update(by: Person, id: string, input: TaskInput): Promise<{ id: string; code: string }> {
    return this.notices.change(by.userId, async (tx, tell) => {
      await tx.$queryRaw`SELECT 1 FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
      const { t, scope, isMine, manages } = await this.open(tx, by, id);
      if (!this.shapes(by, t, isMine, manages))
        throw forbidden('Only whoever gives this task can change it.');
      if (!EDITABLE.includes(t.status))
        throw conflict('handed_in', 'It was already handed in, so it stays as it was agreed.');
      const assignee = await this.checkPlace(tx, by, scope, input);
      await this.files.takeTx(tx, by.userId, input.fileIds);
      const newPerson = input.assigneeId !== t.assigneeId;
      const points =
        !newPerson && input.points === t.points && input.difficulty === t.difficulty
          ? t.points
          : await this.pointsFor(tx, by, input);
      const data = this.fields(input);
      const status: TaskStatus =
        t.status === 'draft'
          ? input.draft
            ? 'draft'
            : 'assigned'
          : newPerson
            ? 'assigned'
            : t.status;
      const after = await tx.task.update({
        where: { id },
        data: {
          ...data,
          points,
          status,
          ...(newPerson ? { progress: 0, stage: null } : {}),
          files: { connect: input.fileIds.map((f) => ({ id: f })) },
        },
      });
      await this.setDependencies(tx, id, input.dependsOnIds, by, scope);
      const changed = [
        t.title !== after.title && 'title',
        (t.about !== after.about || t.acceptance !== after.acceptance) && 'description',
        t.departmentId !== after.departmentId && 'department',
        newPerson && `person (now ${assignee?.name ?? 'nobody'})`,
        t.priority !== after.priority && `priority (now ${after.priority})`,
        t.difficulty !== after.difficulty && `difficulty (now ${after.difficulty})`,
        t.points !== after.points && `points (${t.points} to ${after.points})`,
        isoDayOr(t.dueOn) !== isoDayOr(after.dueOn) &&
          `deadline (now ${isoDayOr(after.dueOn) ?? 'none'})`,
      ].filter((c): c is string => !!c);
      if (changed.length > 0 || status !== t.status)
        await tx.taskEvent.create({
          data: {
            taskId: id,
            kind: 'changed',
            byId: by.userId,
            text: changed.join(', ') || null,
            ...(status !== t.status ? { from: t.status, to: status } : {}),
          },
        });
      if (status === 'assigned' && (newPerson || t.status === 'draft'))
        this.tellAssigned(tell, after, assignee);
      else if (status !== 'draft' && changed.length > 0)
        tell(assignee?.userId, {
          kind: 'task',
          title: `Task changed: ${after.title}`,
          body: changed.join(', '),
          href: `/people/tasks/${id}`,
        });
      return { id, code: t.code };
    });
  }

  // ───────────────────────────── Doing and reviewing ─────────────────────────────

  move(
    by: Person,
    id: string,
    to: TaskStatus,
    note: string | null,
  ): Promise<{ status: TaskStatus }> {
    return this.notices.change(
      by.userId,
      async (tx, tell) => {
        // Two people can press at the same moment; the second sees the first one's result.
        await tx.$queryRaw`SELECT 1 FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
        const { t, isMine, manages } = await this.open(tx, by, id);
        if (!this.moves(by, t, isMine, manages).includes(to)) {
          if (isMine && manages && TASK_MOVES[t.status][to] === 'manager')
            throw forbidden(
              to === 'cancelled'
                ? 'Only whoever gave you this task can cancel it.'
                : "You can't review your own work. Someone else has to.",
            );
          throw conflict('not_now', 'This step is not possible now. Open the task again.');
        }
        if (MOVE_NEEDS_NOTE.includes(to) && !note)
          throw conflict('note_needed', 'Write a few words so the other person knows why.');
        if (to === 'assigned' && !t.assigneeId)
          throw conflict('no_person', 'Choose who does it first.');
        if (to === 'in_progress' || to === 'submitted') {
          const waiting = await tx.taskDependency.findFirst({
            where: { taskId: id, dependsOn: { status: { notIn: [...DONE] } } },
            select: { dependsOn: { select: { code: true } } },
          });
          if (waiting)
            throw conflict('waiting', `${waiting.dependsOn.code} has to be finished first.`);
        }
        const now = new Date();
        const after = await tx.task.update({
          where: { id },
          data: {
            status: to,
            // The first time counts, so a second round of changes doesn't make it late.
            ...(to === 'submitted' ? { submittedAt: t.submittedAt ?? now, progress: 100 } : {}),
            ...(to === 'approved' ? { approvedAt: now, approvedById: by.userId } : {}),
          },
        });
        await tx.taskEvent.create({
          data: { taskId: id, kind: 'status', from: t.status, to, text: note, byId: by.userId },
        });
        if (to === 'approved') await this.points.awardTx(tx, after, by.userId, tell);
        const say = (title: string) => ({
          kind: 'task' as const,
          title: `${title}: ${t.title}`,
          body: note,
          href: `/people/tasks/${id}`,
        });
        if (isMine && (to === 'submitted' || to === 'blocked')) {
          const e = await tx.employee.findUniqueOrThrow({ where: { id: t.assigneeId! } });
          const reviewers = await this.notices.deciders(tx, 'tasks.manage', {
            id: e.id,
            departmentId: t.departmentId,
            managerId: e.managerId,
          });
          tell(reviewers, say(to === 'submitted' ? 'Ready for review' : 'Blocked'));
        } else if (!isMine && to !== 'completed' && to !== 'under_review')
          tell(
            t.assignee?.userId,
            to === 'assigned'
              ? { ...say('New task'), body: t.code }
              : to === 'approved'
                ? {
                    ...say('Approved'),
                    body: t.points > 0 ? `You earned ${t.points} points.` : note,
                  }
                : say(to === 'cancelled' ? 'Cancelled' : 'Please change something'),
          );
        return { status: to };
      },
      to === 'approved',
    );
  }

  progress(by: Person, id: string, progress: number, stage: string | null) {
    return this.notices.change(by.userId, async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM tasks WHERE id = ${id}::uuid FOR UPDATE`;
      const { t, isMine } = await this.open(tx, by, id);
      if (!isMine) throw forbidden('Only the person doing the task reports its progress.');
      if (t.status !== 'in_progress' && t.status !== 'accepted')
        throw conflict('not_now', 'Start the task first.');
      const { stages } = await tx.department.findUniqueOrThrow({ where: { id: t.departmentId } });
      if (stage && !stages.includes(stage)) throw missing('step');
      if (t.progress === progress && t.stage === stage) return { progress, stage };
      await tx.task.update({ where: { id }, data: { progress, stage } });
      await tx.taskEvent.create({
        data: {
          taskId: id,
          kind: 'progress',
          byId: by.userId,
          text: [`${progress}%`, stage].filter(Boolean).join(', '),
        },
      });
      return { progress, stage };
    });
  }

  comment(by: Person, id: string, text: string, fileIds: string[]) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const { t } = await this.open(tx, by, id);
      await this.files.takeTx(tx, by.userId, fileIds);
      await tx.peopleFile.updateMany({ where: { id: { in: fileIds } }, data: { taskId: id } });
      const e = await tx.taskEvent.create({
        data: { taskId: id, kind: 'comment', text, byId: by.userId },
      });
      tell([t.createdById, t.status === 'draft' ? null : t.assignee?.userId], {
        kind: 'task',
        title: `Comment on ${t.title}`,
        body: text.slice(0, 200),
        href: `/people/tasks/${id}`,
      });
      return { id: e.id };
    });
  }

  // ───────────────────────────── Repeating tasks ─────────────────────────────

  async repeats(by: Person): Promise<RepeatRow[]> {
    const s = await this.scopes.of(by, 'tasks.manage');
    const rows = await this.prisma.taskRepeat.findMany({
      where: s.all
        ? {}
        : { OR: [{ departmentId: { in: s.departments } }, { assigneeId: { in: s.team } }] },
      include: { department: named, assignee: named },
      orderBy: [{ active: 'desc' }, { nextOn: 'asc' }],
      take: 200,
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      every: r.every,
      nextOn: isoDay(r.nextOn),
      active: r.active,
      department: r.department,
      assignee: r.assignee,
    }));
  }

  async addRepeat(by: Person, input: z.output<typeof repeatInputSchema>) {
    if (input.firstOn < todayIst()) throw conflict('past', 'The first day is in the past.');
    if (input.every === 'monthly' && Number(input.firstOn.slice(8)) > 28)
      throw conflict('day_28', 'For every month, choose a day up to the 28th.');
    const made = await this.prisma.$transaction(async (tx) => {
      const scope = await this.scopes.of(by, 'tasks.manage');
      await this.checkPlace(tx, by, scope, input);
      const { firstOn, points: _own, ...rest } = input;
      const r = await tx.taskRepeat.create({
        data: {
          ...rest,
          points: await this.pointsFor(tx, by, input),
          nextOn: dayDate(firstOn),
          createdById: by.userId,
        },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'task_repeat.created',
        targetType: 'task_repeat',
        targetId: r.id,
        before: null,
        after: { title: r.title, every: r.every, firstOn, assigneeId: r.assigneeId },
        reason: 'Set up a repeating task',
      });
      return { id: r.id };
    });
    await this.runRepeats();
    return made;
  }

  async stopRepeat(by: Person, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const r = await tx.taskRepeat.findUnique({ where: { id } });
      const s = await this.scopes.of(by, 'tasks.manage');
      if (!r || !(s.all || s.departments.includes(r.departmentId) || s.team.includes(r.assigneeId)))
        throw missing('repeating task');
      if (!r.active) throw conflict('no_change', 'It has already stopped.');
      await tx.taskRepeat.update({ where: { id }, data: { active: false } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'task_repeat.stopped',
        targetType: 'task_repeat',
        targetId: id,
        before: { active: true },
        after: { active: false },
        reason,
      });
      return { id };
    });
  }

  /**
   * Makes today's tasks from the repeating ones. Safe to run twice: one task for one start day.
   * After days without a server, only the latest one is made, not a pile of old ones.
   */
  async runRepeats(today = todayIst()): Promise<number> {
    const due = await this.prisma.taskRepeat.findMany({
      where: { active: true, nextOn: { lte: dayDate(today) } },
      select: { id: true },
      take: 500,
    });
    let made = 0;
    for (const { id } of due)
      made += await this.notices.change(null, async (tx, tell) => {
        await tx.$queryRaw`SELECT 1 FROM task_repeats WHERE id = ${id}::uuid FOR UPDATE`;
        const r = await tx.taskRepeat.findUniqueOrThrow({
          where: { id },
          include: { assignee: { select: { userId: true } } },
        });
        let start = isoDay(r.nextOn);
        if (!r.active || start > today) return 0;
        let next = nextRepeat(start, r.every);
        while (next <= today) {
          start = next;
          next = nextRepeat(start, r.every);
        }
        await tx.taskRepeat.update({ where: { id }, data: { nextOn: dayDate(next) } });
        const t = await tx.task.create({
          data: {
            code: await this.code(tx),
            title: r.title,
            about: r.about,
            acceptance: r.acceptance,
            departmentId: r.departmentId,
            assigneeId: r.assigneeId,
            priority: r.priority,
            difficulty: r.difficulty,
            estimateHours: r.estimateHours,
            points: r.points,
            status: 'assigned',
            startOn: dayDate(start),
            dueOn: dayDate(addDays(start, r.dueInDays)),
            createdById: r.createdById,
            repeatId: id,
            events: { create: { kind: 'created' } },
          },
        });
        this.tellAssigned(tell, t, r.assignee);
        return 1;
      });
    return made;
  }
}
