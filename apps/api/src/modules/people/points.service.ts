import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type achievementInputSchema,
  type AchievementRule,
  type AchievementView,
  addDays,
  hasLeft,
  holds,
  type LeaderboardView,
  type PERIODS,
  type PointsView,
  todayIst,
} from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import type { Task } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { NoticesService, type Tell } from './notices.service.js';
import { covers, ScopeService } from './scope.service.js';
import {
  conflict,
  CURRENT,
  istStart,
  lockOrg,
  missing,
  named,
  selfId,
  type Tx,
  unique,
} from './shared.js';

const PAGE = 30;
type Period = (typeof PERIODS)[number];
const istDay = (d: Date) => todayIst(d);
/** The Monday of a calendar day. */
const monday = (d: string) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));

function periodStart(p: Period, today = todayIst()): string | null {
  if (p === 'all') return null;
  if (p === 'week') return monday(today);
  const month =
    p === 'month'
      ? today.slice(5, 7)
      : String(Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0');
  return `${today.slice(0, 4)}-${month}-01`;
}

/**
 * The points ledger. Points come from an approved task, or from someone who may correct them;
 * nothing is ever changed or removed, only added.
 */
@Injectable()
export class PointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly notices: NoticesService,
    private readonly staff: StaffService,
    private readonly rows: AdminRowsService,
    private readonly files: FilesService,
  ) {}

  /** Called only from the approval of a task. A second award for a task fails in the database. */
  async awardTx(tx: Tx, task: Task, byUserId: string, tell: Tell): Promise<void> {
    const employeeId = task.assigneeId!;
    if (task.points > 0)
      await tx.pointEntry.create({
        data: {
          employeeId,
          kind: 'award',
          points: task.points,
          taskId: task.id,
          reason: `${task.code} approved`,
          byId: byUserId,
        },
      });
    await this.earnTx(tx, employeeId, tell);
  }

  /** What a person has reached towards each rule. */
  private async counts(
    tx: Tx,
    employeeId: string,
  ): Promise<Record<Exclude<AchievementRule, 'given'>, number>> {
    const [done, thanks] = await Promise.all([
      tx.task.findMany({
        where: { assigneeId: employeeId, approvedAt: { not: null } },
        select: { approvedAt: true, submittedAt: true, dueOn: true, difficulty: true },
      }),
      tx.recognition.findMany({
        where: { toId: employeeId, hiddenAt: null },
        distinct: ['fromId'],
        select: { fromId: true },
      }),
    ]);
    const weeks = [...new Set(done.map((t) => monday(istDay(t.approvedAt!))))].sort();
    let longest = 0;
    let run = 0;
    weeks.forEach((w, i) => {
      run = i > 0 && addDays(weeks[i - 1]!, 7) === w ? run + 1 : 1;
      longest = Math.max(longest, run);
    });
    return {
      tasks_done: done.length,
      tasks_on_time: done.filter(
        (t) =>
          t.dueOn && t.submittedAt && istDay(t.submittedAt) <= t.dueOn.toISOString().slice(0, 10),
      ).length,
      weeks_in_a_row: longest,
      big_tasks: done.filter((t) => t.difficulty === 'advanced' || t.difficulty === 'critical')
        .length,
      thanks_received: thanks.length,
    };
  }

  /** Gives every achievement whose rule is now met. Nothing earned is ever taken away. */
  async earnTx(tx: Tx, employeeId: string, tell: Tell): Promise<void> {
    const open = await tx.achievement.findMany({
      where: { active: true, rule: { not: 'given' }, earned: { none: { employeeId } } },
    });
    if (open.length === 0) return;
    const [counts, e] = await Promise.all([
      this.counts(tx, employeeId),
      tx.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { userId: true } }),
    ]);
    for (const a of open) {
      if ((counts[a.rule as keyof typeof counts] ?? 0) < a.threshold) continue;
      const { count } = await tx.employeeAchievement.createMany({
        data: { employeeId, achievementId: a.id },
        skipDuplicates: true,
      });
      if (count > 0)
        tell(e.userId, {
          kind: 'points',
          title: `You earned ${a.name}`,
          body: a.about,
          href: '/people/achievements',
        });
    }
  }

  private async target(tx: Tx, by: Person, employeeId: string) {
    if (employeeId === by.employeeId)
      throw forbidden("You can't change your own points or give yourself an achievement.");
    const e = await tx.employee.findUnique({ where: { id: employeeId } });
    if (!e || hasLeft(e.status)) throw missing('employee');
    return e;
  }

  adjust(by: Person, input: { employeeId: string; points: number; reason: string }) {
    return this.notices.change(
      by.userId,
      async (tx, tell) => {
        const e = await this.target(tx, by, input.employeeId);
        const entry = await tx.pointEntry.create({
          data: { ...input, kind: 'adjustment', byId: by.userId },
        });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'points.adjusted',
          targetType: 'employee',
          targetId: e.id,
          before: null,
          after: { entryId: entry.id, points: input.points },
          reason: input.reason,
        });
        tell(e.userId, {
          kind: 'points',
          title: `${input.points > 0 ? 'Points added' : 'Points taken back'}: ${Math.abs(input.points)}`,
          body: input.reason,
          href: '/people/points',
        });
        return { id: entry.id };
      },
      true,
    );
  }

  reverse(by: Person, id: string, reason: string) {
    return unique(
      this.notices.change(
        by.userId,
        async (tx, tell) => {
          const entry = await tx.pointEntry.findUnique({ where: { id } });
          if (!entry) throw missing('entry');
          if (entry.kind === 'reversal')
            throw conflict('is_reversal', 'This entry already takes another one back.');
          const e = await this.target(tx, by, entry.employeeId);
          const back = await tx.pointEntry.create({
            data: {
              employeeId: e.id,
              kind: 'reversal',
              points: -entry.points,
              taskId: entry.taskId,
              reversesId: id,
              reason,
              byId: by.userId,
            },
          });
          await this.staff.audit(tx, {
            adminId: by.userId,
            action: 'points.reversed',
            targetType: 'employee',
            targetId: e.id,
            before: { entryId: id, points: entry.points },
            after: { entryId: back.id, points: back.points },
            reason,
          });
          tell(e.userId, {
            kind: 'points',
            title: 'A points entry was reversed',
            body: reason,
            href: '/people/points',
          });
          return { id: back.id };
        },
        true,
      ),
      'This entry was already reversed.',
    );
  }

  /** The person's own entries; someone else's for those who manage their tasks or the points. */
  async view(by: Person, employeeId: string | undefined, cursor?: string): Promise<PointsView> {
    const id = employeeId ?? selfId(by);
    const e = await this.prisma.employee.findUnique({
      where: { id },
      select: { id: true, name: true, departmentId: true },
    });
    if (!e) throw missing('employee');
    if (id !== by.employeeId && !holds(by, 'points.manage'))
      if (!covers(await this.scopes.of(by, 'tasks.manage'), e)) throw forbidden();
    const [found, total, month] = await Promise.all([
      this.prisma.pointEntry.findMany({
        where: { employeeId: id },
        orderBy: { id: 'desc' },
        take: PAGE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: {
          task: { select: { id: true, code: true, title: true } },
          reversedBy: { select: { id: true } },
        },
      }),
      this.total(id),
      this.total(id, periodStart('month')!),
    ]);
    const items = found.slice(0, PAGE);
    const names = await this.rows.staffNames(items.map((i) => i.byId));
    return {
      employee: { id: e.id, name: e.name },
      total,
      thisMonth: month,
      items: items.map((i) => ({
        id: i.id,
        kind: i.kind,
        points: i.points,
        reason: i.reason,
        task: i.task,
        byName: names.get(i.byId) ?? null,
        at: i.createdAt.toISOString(),
        reversed: !!i.reversedBy,
      })),
      nextCursor: found.length > PAGE ? items.at(-1)!.id : null,
    };
  }

  async total(employeeId: string, from?: string): Promise<number> {
    const sum = await this.prisma.pointEntry.aggregate({
      where: { employeeId, ...(from ? { createdAt: { gte: istStart(from) } } : {}) },
      _sum: { points: true },
    });
    return sum._sum.points ?? 0;
  }

  /**
   * Most points first; the same points share a place. Only people with points are listed, so
   * nobody is shown at the bottom, and days on leave count for nothing either way.
   */
  async leaderboard(
    by: Person,
    q: { period: Period; departmentId?: string | undefined },
  ): Promise<LeaderboardView> {
    const from = periodStart(q.period);
    const { leaderboardFor } = await this.prisma.peopleSettings.findUniqueOrThrow({
      where: { id: 1 },
    });
    const visible =
      leaderboardFor === 'everyone' ||
      by.role === 'super_admin' ||
      holds(by, 'points.manage') ||
      (leaderboardFor === 'leads' && (by.leads || holds(by, 'tasks.manage')));
    if (!visible) return { visible, period: q.period, from, rows: [] };
    const since = from ? { createdAt: { gte: istStart(from) } } : {};
    const sums = await this.prisma.pointEntry.groupBy({
      by: ['employeeId'],
      where: {
        ...since,
        employee: { ...CURRENT, ...(q.departmentId ? { departmentId: q.departmentId } : {}) },
      },
      _sum: { points: true },
    });
    const top = sums
      .map((s) => ({ id: s.employeeId, points: s._sum.points ?? 0 }))
      .filter((s) => s.points > 0)
      .sort((a, b) => b.points - a.points)
      .slice(0, 100);
    const ids = top.map((t) => t.id);
    const [people, tasks] = await Promise.all([
      this.prisma.employee.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          name: true,
          department: named,
          photoFile: { select: { key: true } },
        },
      }),
      this.prisma.pointEntry.groupBy({
        by: ['employeeId'],
        where: { ...since, employeeId: { in: ids }, kind: 'award', reversedBy: null },
        _count: { _all: true },
      }),
    ]);
    const person = new Map(people.map((p) => [p.id, p]));
    const done = new Map(tasks.map((t) => [t.employeeId, t._count._all]));
    return {
      visible,
      period: q.period,
      from,
      rows: await Promise.all(
        top.map(async (t) => {
          const p = person.get(t.id)!;
          return {
            rank: top.findIndex((o) => o.points === t.points) + 1,
            employee: {
              id: p.id,
              name: p.name,
              department: p.department?.name ?? null,
              photoUrl: p.photoFile ? await this.files.url(p.photoFile.key) : null,
            },
            points: t.points,
            tasks: done.get(t.id) ?? 0,
            isMe: t.id === by.employeeId,
          };
        }),
      ),
    };
  }

  // ───────────────────────────── Achievements ─────────────────────────────

  async achievements(by: Person): Promise<AchievementView[]> {
    const [all, counts] = await Promise.all([
      this.prisma.achievement.findMany({
        where: holds(by, 'people.policies.manage') ? {} : { active: true },
        orderBy: { createdAt: 'asc' },
        include: {
          earned: {
            where: { employee: CURRENT },
            orderBy: { createdAt: 'desc' },
            include: { employee: named },
          },
        },
      }),
      by.employeeId ? this.counts(this.prisma, by.employeeId) : null,
    ]);
    return all.map((a) => ({
      id: a.id,
      name: a.name,
      about: a.about,
      rule: a.rule as AchievementRule,
      threshold: a.threshold,
      active: a.active,
      mine: counts && a.rule !== 'given' ? (counts[a.rule as keyof typeof counts] ?? 0) : null,
      earnedAt:
        a.earned.find((e) => e.employeeId === by.employeeId)?.createdAt.toISOString() ?? null,
      holders: a.earned
        .slice(0, 12)
        .map((e) => ({ name: e.employee.name, at: e.createdAt.toISOString() })),
    }));
  }

  saveAchievement(by: Person, id: string | null, input: z.output<typeof achievementInputSchema>) {
    const { reason, ...data } = input;
    return unique(
      this.prisma.$transaction(async (tx) => {
        await lockOrg(tx);
        const before = id ? await tx.achievement.findUnique({ where: { id } }) : null;
        if (id && !before) throw missing('achievement');
        const after = id
          ? await tx.achievement.update({ where: { id }, data })
          : await tx.achievement.create({ data });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: id ? 'achievement.changed' : 'achievement.created',
          targetType: 'achievement',
          targetId: after.id,
          before,
          after,
          reason,
        });
        return { id: after.id };
      }),
      'There is already an achievement with this name.',
    );
  }

  give(by: Person, id: string, input: { employeeId: string; reason: string }) {
    return unique(
      this.notices.change(by.userId, async (tx, tell) => {
        const a = await tx.achievement.findUnique({ where: { id } });
        if (!a?.active) throw missing('achievement');
        if (a.rule !== 'given')
          throw new AppError(
            'earned_by_rule',
            'This one is earned by its rule, not given.',
            HttpStatus.BAD_REQUEST,
          );
        const e = await this.target(tx, by, input.employeeId);
        await tx.employeeAchievement.create({
          data: { employeeId: e.id, achievementId: id, byId: by.userId, reason: input.reason },
        });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'achievement.given',
          targetType: 'employee',
          targetId: e.id,
          before: null,
          after: { achievement: a.name },
          reason: input.reason,
        });
        tell(e.userId, {
          kind: 'points',
          title: `You received ${a.name}`,
          body: input.reason,
          href: '/people/achievements',
        });
        return { id };
      }),
      'They already have this achievement.',
    );
  }
}
