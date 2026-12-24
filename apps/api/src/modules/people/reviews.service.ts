import { Injectable } from '@nestjs/common';
import {
  addDays,
  holds,
  type LeadershipView,
  type milestoneInputSchema,
  type reviewManagerSchema,
  type reviewRoundInputSchema,
  type ReviewText,
  type TeamReviewsView,
  type TeamReviewView,
} from '@xatu/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { NoticesService } from './notices.service.js';
import {
  cardInclude,
  conflict,
  CURRENT,
  dayDate,
  isoDay,
  isoDayOr,
  istStart,
  missing,
  named,
} from './shared.js';

const include = {
  round: true,
  employee: named,
  reviewer: named,
} as const satisfies Prisma.PerformanceReviewInclude;
type Row = Prisma.PerformanceReviewGetPayload<{ include: typeof include }>;

/**
 * Performance reviews: a talk between a person and whoever they report to, kept apart from the
 * leaderboard. A rating changes nothing by itself: no pay, title or job depends on it here.
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly files: FilesService,
    private readonly staff: StaffService,
  ) {}

  private async facts(r: Row) {
    const from = istStart(isoDay(r.round.fromDay));
    const to = istStart(addDays(isoDay(r.round.toDay), 1));
    const within = { gte: from, lt: to };
    const [tasks, points] = await Promise.all([
      this.prisma.task.findMany({
        where: { assigneeId: r.employeeId, approvedAt: within },
        select: { dueOn: true, submittedAt: true },
      }),
      this.prisma.pointEntry.aggregate({
        where: { employeeId: r.employeeId, createdAt: within },
        _sum: { points: true },
      }),
    ]);
    return {
      tasks: tasks.length,
      onTime: tasks.filter(
        (t) => t.dueOn && t.submittedAt && t.submittedAt < istStart(addDays(isoDay(t.dueOn), 1)),
      ).length,
      points: points._sum.points ?? 0,
    };
  }

  private async view(by: Person, r: Row): Promise<TeamReviewView> {
    const isMe = r.employeeId === by.employeeId;
    const writes =
      !isMe && (r.reviewerId ? r.reviewerId === by.employeeId : holds(by, 'people.reviews.manage'));
    const seesManager = r.sharedAt !== null || writes;
    return {
      id: r.id,
      round: {
        id: r.round.id,
        name: r.round.name,
        from: isoDay(r.round.fromDay),
        to: isoDay(r.round.toDay),
        closed: r.round.closedAt !== null,
      },
      employee: r.employee,
      reviewer: r.reviewer,
      isMe,
      self: r.self as ReviewText | null,
      manager:
        r.manager && r.rating !== null && seesManager
          ? { ...(r.manager as ReviewText), rating: r.rating }
          : null,
      sharedAt: r.sharedAt?.toISOString() ?? null,
      acknowledgedAt: r.acknowledgedAt?.toISOString() ?? null,
      facts: await this.facts(r),
      mayReview: writes && !r.round.closedAt && !r.sharedAt,
    };
  }

  async list(by: Person): Promise<TeamReviewsView> {
    const runs = holds(by, 'people.reviews.manage');
    const me = by.employeeId ?? '00000000-0000-0000-0000-000000000000';
    const [mine, toWrite, rounds] = await Promise.all([
      this.prisma.performanceReview.findMany({
        where: { employeeId: me },
        include,
        orderBy: { id: 'desc' },
        take: 20,
      }),
      this.prisma.performanceReview.findMany({
        where: {
          employeeId: { not: me },
          ...(runs ? {} : { reviewerId: me }),
          // Nobody has to write one for someone who has left; a shared one stays.
          OR: [{ sharedAt: { not: null } }, { employee: CURRENT }],
        },
        include,
        orderBy: [{ roundId: 'desc' }, { id: 'asc' }],
        take: 100,
      }),
      runs
        ? this.prisma.reviewRound.findMany({
            include: { reviews: { include: { employee: named } } },
            orderBy: { id: 'desc' },
            take: 20,
          })
        : [],
    ]);
    return {
      mine: await Promise.all(mine.map((r) => this.view(by, r))),
      toWrite: await Promise.all(toWrite.map((r) => this.view(by, r))),
      rounds: rounds.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        from: isoDay(r.fromDay),
        to: isoDay(r.toDay),
        closedAt: r.closedAt?.toISOString() ?? null,
        people: r.reviews.length,
        shared: r.reviews.filter((x) => x.sharedAt).length,
        noReviewer: r.reviews.filter((x) => !x.reviewerId).map((x) => x.employee.name),
      })),
    };
  }

  /** One review for everyone here now. Whoever they report to writes it, else their head. */
  startRound(by: Person, input: z.output<typeof reviewRoundInputSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const people = await tx.employee.findMany({
        where: CURRENT,
        include: { department: { select: { headId: true } } },
      });
      if (people.length === 0) throw conflict('nobody', 'Add employees first.');
      const round = await tx.reviewRound.create({
        data: {
          name: input.name,
          kind: input.kind,
          fromDay: dayDate(input.from),
          toDay: dayDate(input.to),
          createdById: by.userId,
          reviews: {
            create: people.map((p) => {
              const head = p.department?.headId;
              return {
                employeeId: p.id,
                reviewerId: p.managerId ?? (head === p.id ? null : head) ?? null,
              };
            }),
          },
        },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'review_round.started',
        targetType: 'review_round',
        targetId: round.id,
        before: null,
        after: { name: round.name, people: people.length },
        reason: 'Started a review round',
      });
      tell(
        people.map((p) => p.userId),
        {
          kind: 'review',
          title: `Review: ${round.name}`,
          body: 'Write your own part first.',
          href: '/people/reviews',
        },
      );
      return { id: round.id };
    });
  }

  closeRound(by: Person, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reviewRound.updateMany({
        where: { id, closedAt: null },
        data: { closedAt: new Date() },
      });
      if (count === 0) throw missing('open round');
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'review_round.closed',
        targetType: 'review_round',
        targetId: id,
        before: null,
        after: { closed: true },
        reason,
      });
      return { id };
    });
  }

  writeSelf(by: Person, id: string, text: ReviewText) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const r = await tx.performanceReview.findUnique({
        where: { id },
        include: { round: true, employee: true, reviewer: true },
      });
      if (!r || !by.employeeId || r.employeeId !== by.employeeId) throw missing('review');
      if (r.round.closedAt || r.sharedAt)
        throw conflict('closed', 'This review is finished, so it stays as it is.');
      await tx.performanceReview.update({ where: { id }, data: { self: text } });
      if (!r.self)
        tell(r.reviewer?.userId, {
          kind: 'review',
          title: `${r.employee.name} wrote their part of ${r.round.name}`,
          href: '/people/reviews',
        });
      return { id };
    });
  }

  writeManager(by: Person, id: string, input: z.output<typeof reviewManagerSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const r = await tx.performanceReview.findUnique({
        where: { id },
        include: { round: true, employee: true },
      });
      if (r && r.employeeId === by.employeeId) throw forbidden("You can't review yourself.");
      const writes =
        r && (r.reviewerId ? r.reviewerId === by.employeeId : holds(by, 'people.reviews.manage'));
      if (!r || !writes) throw missing('review');
      if (r.round.closedAt || r.sharedAt)
        throw conflict('closed', 'This review was already shared, so it stays as it is.');
      const { rating, share, ...text } = input;
      await tx.performanceReview.update({
        where: { id },
        data: { manager: text, rating, ...(share ? { sharedAt: new Date() } : {}) },
      });
      if (share)
        tell(r.employee.userId, {
          kind: 'review',
          title: `Your review for ${r.round.name} is ready`,
          href: '/people/reviews',
        });
      return { id };
    });
  }

  async acknowledge(by: Person, id: string) {
    const { count } = await this.prisma.performanceReview.updateMany({
      where: {
        id,
        employeeId: by.employeeId ?? '00000000-0000-0000-0000-000000000000',
        sharedAt: { not: null },
        acknowledgedAt: null,
      },
      data: { acknowledgedAt: new Date() },
    });
    if (count === 0) throw missing('review');
    return { id };
  }

  // ───────────────────────────── Founders and leadership ─────────────────────────────

  async leadership(): Promise<LeadershipView> {
    const [people, milestones] = await Promise.all([
      this.prisma.employee.findMany({
        where: {
          ...CURRENT,
          OR: [{ founderStatus: { not: null } }, { designation: { level: { lte: 3 } } }],
        },
        include: cardInclude,
        orderBy: { code: 'asc' },
      }),
      this.prisma.milestone.findMany({
        include: { owner: named },
        orderBy: [{ day: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
        take: 100,
      }),
    ]);
    const cards = await this.files.cards(people);
    cards.sort((a, b) => (a.designation?.level ?? 99) - (b.designation?.level ?? 99));
    return {
      people: cards,
      milestones: milestones.map((m) => ({
        id: m.id,
        kind: m.kind,
        title: m.title,
        about: m.about,
        status: m.status,
        day: isoDayOr(m.day),
        owner: m.owner,
      })),
    };
  }

  saveMilestone(by: Person, id: string | null, input: z.output<typeof milestoneInputSchema>) {
    return this.notices.change(by.userId, async (tx) => {
      const before = id ? await tx.milestone.findUnique({ where: { id } }) : null;
      if (id && !before) throw missing('entry');
      if (input.ownerId && !(await tx.employee.findUnique({ where: { id: input.ownerId } })))
        throw missing('employee');
      const data = { ...input, day: input.day ? dayDate(input.day) : null };
      const after = id
        ? await tx.milestone.update({ where: { id }, data })
        : await tx.milestone.create({ data });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: id ? 'milestone.changed' : 'milestone.created',
        targetType: 'milestone',
        targetId: after.id,
        before,
        after,
        reason: 'Founders and leadership',
      });
      return { id: after.id };
    });
  }
}
