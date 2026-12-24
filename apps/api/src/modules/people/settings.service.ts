import { Injectable } from '@nestjs/common';
import {
  type leaveTypeInputSchema,
  type PeopleSettingsView,
  type settingsInputSchema,
  TASK_DIFFICULTIES,
  type TaskDifficulty,
} from '@xatu/shared';
import type { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Person } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { dayDate, isoDay, lockOrg, missing, unique } from './shared.js';

/** The rules of the company: all of them rows that people change, none of them in code. */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
  ) {}

  async view(): Promise<PeopleSettingsView> {
    const [s, rules, types, holidays] = await Promise.all([
      this.prisma.peopleSettings.findUniqueOrThrow({ where: { id: 1 } }),
      this.prisma.pointRule.findMany(),
      this.prisma.leaveType.findMany({
        orderBy: [{ active: 'desc' }, { createdAt: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.holiday.findMany({ orderBy: { day: 'asc' }, take: 400 }),
    ]);
    return {
      leaderboardFor: s.leaderboardFor as PeopleSettingsView['leaderboardFor'],
      workdays: s.workdays,
      dayStart: s.dayStart,
      dayEnd: s.dayEnd,
      points: Object.fromEntries(rules.map((r) => [r.difficulty, r.points])) as Record<
        TaskDifficulty,
        number
      >,
      onboarding: s.onboarding,
      offboarding: s.offboarding,
      leaveTypes: types.map((t) => ({
        id: t.id,
        name: t.name,
        yearlyDays: t.yearlyDays?.toNumber() ?? null,
        paid: t.paid,
        active: t.active,
      })),
      holidays: holidays.map((h) => ({ id: h.id, day: isoDay(h.day), name: h.name })),
    };
  }

  /** New points apply to tasks given from now on; given tasks keep theirs. */
  async save(by: Person, input: z.output<typeof settingsInputSchema>) {
    const { reason, points, ...data } = input;
    return this.prisma.$transaction(async (tx) => {
      await lockOrg(tx);
      const [before, rules] = await Promise.all([
        tx.peopleSettings.findUniqueOrThrow({ where: { id: 1 } }),
        tx.pointRule.findMany(),
      ]);
      const after = await tx.peopleSettings.update({
        where: { id: 1 },
        data: { ...data, workdays: [...new Set(data.workdays)].sort() },
      });
      for (const difficulty of TASK_DIFFICULTIES)
        await tx.pointRule.update({ where: { difficulty }, data: { points: points[difficulty] } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'people_settings.changed',
        targetType: 'people_settings',
        targetId: '1',
        before: {
          ...before,
          points: Object.fromEntries(rules.map((r) => [r.difficulty, r.points])),
        },
        after: { ...after, points },
        reason,
      });
      return { saved: true };
    });
  }

  saveLeaveType(by: Person, id: string | null, input: z.output<typeof leaveTypeInputSchema>) {
    const { reason, ...data } = input;
    return unique(
      this.prisma.$transaction(async (tx) => {
        const before = id ? await tx.leaveType.findUnique({ where: { id } }) : null;
        if (id && !before) throw missing('leave type');
        const after = id
          ? await tx.leaveType.update({ where: { id }, data })
          : await tx.leaveType.create({ data });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: id ? 'leave_type.changed' : 'leave_type.created',
          targetType: 'leave_type',
          targetId: after.id,
          before,
          after,
          reason,
        });
        return { id: after.id };
      }),
      'There is already a leave type with this name.',
    );
  }

  addHoliday(by: Person, input: { day: string; name: string; reason: string }) {
    return unique(
      this.prisma.$transaction(async (tx) => {
        const h = await tx.holiday.create({ data: { day: dayDate(input.day), name: input.name } });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'holiday.added',
          targetType: 'holiday',
          targetId: h.id,
          before: null,
          after: { day: input.day, name: input.name },
          reason: input.reason,
        });
        return { id: h.id };
      }),
      'There is already a holiday on this day.',
    );
  }

  removeHoliday(by: Person, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const h = await tx.holiday.findUnique({ where: { id } });
      if (!h) throw missing('holiday');
      await tx.holiday.delete({ where: { id } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'holiday.removed',
        targetType: 'holiday',
        targetId: id,
        before: { day: isoDay(h.day), name: h.name },
        after: null,
        reason,
      });
      return { id };
    });
  }
}
