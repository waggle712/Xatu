import { Injectable } from '@nestjs/common';
import { addDays, type HomeView, holds, todayIst, type WorkspaceView } from '@xatu/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { CommsService } from './comms.service.js';
import { FilesService } from './files.service.js';
import { PointsService } from './points.service.js';
import { inScope, isEmpty, ScopeService } from './scope.service.js';
import { cardInclude, CURRENT, dayDate, isoDay, istStart, missing } from './shared.js';
import { TasksService } from './tasks.service.js';
import { TimeService } from './time.service.js';

const NONE = { todo: 0, doing: 0, review: 0, done: 0, overdue: 0 };

/** Everyone's own first page, and the page of one department. */
@Injectable()
export class HomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly tasks: TasksService,
    private readonly points: PointsService,
    private readonly time: TimeService,
    private readonly comms: CommsService,
    private readonly files: FilesService,
    private readonly rows: AdminRowsService,
  ) {}

  async home(by: Person): Promise<HomeView> {
    const id = by.employeeId;
    const today = todayIst();
    const [waiting, announcements, holidays] = await Promise.all([
      this.waiting(by),
      this.comms.announcements(by),
      this.prisma.holiday.findMany({
        where: { day: { gte: dayDate(today), lte: dayDate(addDays(today, 60)) } },
        orderBy: { day: 'asc' },
        take: 4,
      }),
    ]);
    const shared = {
      waiting,
      announcements: announcements
        .filter((a) => (a.needsAck ? !a.acknowledgedAt : !a.readAt))
        .slice(0, 5)
        .map((a) => ({ id: a.id, title: a.title, needsAck: a.needsAck, at: a.at })),
      holidays: holidays.map((h) => ({ day: isoDay(h.day), name: h.name })),
    };
    if (!id)
      return {
        ...shared,
        me: null,
        tasks: { ...NONE, next: [], progress: null },
        points: { total: 0, month: 0 },
        achievements: [],
        attendance: null,
        leaveToday: null,
        announcements: [],
        heads: [],
      };
    const [me, counts, next, total, month, earned, attendance, leaveToday] = await Promise.all([
      this.prisma.employee.findUniqueOrThrow({
        where: { id },
        include: {
          ...cardInclude,
          headOf: { where: { active: true }, select: { id: true, name: true } },
        },
      }),
      this.tasks.counts({ assigneeId: id, status: { not: 'draft' } }),
      this.tasks.next(id, 5),
      this.points.total(id),
      this.points.total(id, `${today.slice(0, 7)}-01`),
      this.prisma.employeeAchievement.findMany({
        where: { employeeId: id },
        include: { achievement: true },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      this.time.today(id),
      this.time.onLeave(id),
    ]);
    const { all: _all, ...tabs } = counts;
    return {
      ...shared,
      me: (await this.files.cards([me]))[0]!,
      tasks: {
        ...tabs,
        next,
        progress: next.length
          ? Math.round(next.reduce((a, t) => a + t.progress, 0) / next.length)
          : null,
      },
      points: { total, month },
      achievements: earned.map((a) => ({
        name: a.achievement.name,
        about: a.achievement.about,
        at: a.createdAt.toISOString(),
      })),
      attendance,
      leaveToday,
      heads: me.headOf,
    };
  }

  /** What only this person (and others with the same permission) can move on. */
  private async waiting(by: Person): Promise<HomeView['waiting']> {
    const [work, time] = await Promise.all([
      this.scopes.of(by, 'tasks.manage'),
      this.scopes.of(by, 'people.time.manage'),
    ]);
    const notMe = by.employeeId ? { not: by.employeeId } : undefined;
    const people = { AND: [CURRENT, inScope(time), ...(notMe ? [{ id: notMe }] : [])] };
    const [review, leave, fixes, cases, resignations, reviews] = await Promise.all([
      isEmpty(work)
        ? 0
        : this.prisma.task.count({
            where: {
              AND: [
                this.tasks.managed(by, work),
                {
                  status: { in: ['submitted', 'under_review'] },
                  ...(notMe ? { assigneeId: notMe } : {}),
                },
              ],
            },
          }),
      isEmpty(time)
        ? 0
        : this.prisma.leaveRequest.count({ where: { status: 'pending', employee: people } }),
      isEmpty(time)
        ? 0
        : this.prisma.attendanceFix.count({ where: { status: 'pending', employee: people } }),
      holds(by, 'people.cases.manage')
        ? this.prisma.hrCase.count({ where: { status: 'open' } })
        : 0,
      holds(by, 'people.hiring.manage')
        ? this.prisma.resignation.count({ where: { status: 'submitted' } })
        : 0,
      by.employeeId
        ? this.prisma.performanceReview.count({
            where: {
              reviewerId: by.employeeId,
              sharedAt: null,
              round: { closedAt: null },
              employee: CURRENT,
            },
          })
        : 0,
    ]);
    return [
      { text: 'Tasks to review', count: review, href: '/people/tasks?tab=review' },
      { text: 'Leave requests', count: leave, href: '/people/leave' },
      { text: 'Attendance corrections', count: fixes, href: '/people/attendance' },
      { text: 'Feedback and HR requests', count: cases, href: '/people/feedback' },
      { text: 'Resignations', count: resignations, href: '/people/offboarding' },
      { text: 'Performance reviews to write', count: reviews, href: '/people/reviews' },
    ].filter((w) => w.count > 0);
  }

  async workspace(by: Person, id: string): Promise<WorkspaceView> {
    const d = await this.prisma.department.findUnique({
      where: { id },
      include: { head: { select: { name: true } } },
    });
    if (!d) throw missing('department');
    const scope = await this.scopes.of(by, 'tasks.manage');
    const manages = scope.all || scope.departments.includes(id);
    const members = await this.prisma.employee.findMany({
      where: {
        ...CURRENT,
        OR: [{ departmentId: id }, { extraDepartments: { some: { departmentId: id } } }],
      },
      include: cardInclude,
      orderBy: { code: 'asc' },
      take: 500,
    });
    return {
      department: {
        id: d.id,
        name: d.name,
        about: d.about,
        headName: d.head?.name ?? null,
        stages: d.stages,
      },
      members: await this.files.cards(members),
      work: manages ? await this.work(id, d.stages) : null,
    };
  }

  private async work(departmentId: string, stages: string[]): Promise<WorkspaceView['work']> {
    const month = istStart(`${todayIst().slice(0, 7)}-01`);
    const [counts, points, byStage, events] = await Promise.all([
      this.tasks.counts({ departmentId, status: { not: 'cancelled' } }),
      this.prisma.pointEntry.aggregate({
        where: { task: { departmentId }, createdAt: { gte: month } },
        _sum: { points: true },
      }),
      this.prisma.task.groupBy({
        by: ['stage'],
        where: { departmentId, status: { in: ['in_progress', 'blocked', 'revision_requested'] } },
        _count: { _all: true },
      }),
      this.prisma.taskEvent.findMany({
        where: { task: { departmentId }, kind: { in: ['created', 'status'] } },
        include: { task: { select: { id: true, code: true, title: true } } },
        orderBy: { id: 'desc' },
        take: 12,
      }),
    ]);
    const names = await this.rows.staffNames(events.map((e) => e.byId));
    return {
      counts,
      pointsThisMonth: points._sum.points ?? 0,
      byStage: stages.map((stage) => ({
        stage,
        tasks: byStage.find((s) => s.stage === stage)?._count._all ?? 0,
      })),
      recent: events.map((e) => ({
        id: e.id,
        taskId: e.task.id,
        code: e.task.code,
        title: e.task.title,
        to: e.to,
        byName: e.byId ? (names.get(e.byId) ?? null) : null,
        at: e.createdAt.toISOString(),
      })),
    };
  }
}
