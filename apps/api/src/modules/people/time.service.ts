import { Injectable } from '@nestjs/common';
import {
  addDays,
  type attendanceFixSchema,
  type AttendanceDayView,
  type AttendanceFixView,
  type AttendanceToday,
  type AttendanceView,
  type LeaveView,
  type leaveInputSchema,
  type MyLeave,
  todayIst,
  type WORK_MODES,
} from '@xatu/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { NoticesService } from './notices.service.js';
import { covers, inScope, type Scope, ScopeService } from './scope.service.js';
import {
  conflict,
  CURRENT,
  dayDate,
  isoDay,
  isoDayOr,
  missing,
  named,
  selfId,
  type Tx,
} from './shared.js';

type Mode = (typeof WORK_MODES)[number];
/** Someone who starts late and ends after midnight still ends the same day's work. */
const LONGEST_DAY_MS = 16 * 3_600_000;
const minutes = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60_000);
const range = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};
const lockPerson = (tx: Tx, id: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`people.time:${id}`}))`;

const leaveInclude = {
  employee: { select: { id: true, name: true, departmentId: true, managerId: true, userId: true } },
  type: { select: { name: true } },
  file: { select: { id: true, name: true, bytes: true } },
} as const satisfies Prisma.LeaveRequestInclude;
type LeaveRow = Prisma.LeaveRequestGetPayload<{ include: typeof leaveInclude }>;

/**
 * Attendance and leave. Attendance is what the person records: when they start and end, and
 * where they work. Nothing is measured: no location, screen, camera or typing.
 */
@Injectable()
export class TimeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly notices: NoticesService,
    private readonly files: FilesService,
    private readonly rows: AdminRowsService,
  ) {}

  /** Which days are worked, from the settings and the holidays. */
  private async calendar(tx: Tx, from: string, to: string) {
    const [s, holidays] = await Promise.all([
      tx.peopleSettings.findUniqueOrThrow({ where: { id: 1 } }),
      tx.holiday.findMany({ where: { day: { gte: dayDate(from), lte: dayDate(to) } } }),
    ]);
    const names = new Map(holidays.map((h) => [isoDay(h.day), h.name]));
    return {
      holiday: (d: string) => names.get(d) ?? null,
      works: (d: string) => !names.has(d) && s.workdays.includes(new Date(d).getUTCDay()),
    };
  }

  // ───────────────────────────── Attendance ─────────────────────────────

  check(by: Person, action: 'in' | 'out', mode: Mode) {
    const employeeId = selfId(by);
    return this.notices.change(by.userId, async (tx) => {
      await lockPerson(tx, employeeId);
      const now = new Date();
      if (action === 'in') {
        const day = dayDate(todayIst(now));
        if (await tx.attendanceDay.findUnique({ where: { employeeId_day: { employeeId, day } } }))
          throw conflict(
            'already',
            'You already checked in today. Ask for a correction if needed.',
          );
        await tx.attendanceDay.create({ data: { employeeId, day, inAt: now, mode } });
      } else {
        const open = await tx.attendanceDay.findFirst({
          where: {
            employeeId,
            outAt: null,
            inAt: { gt: new Date(now.getTime() - LONGEST_DAY_MS), lt: now },
          },
          orderBy: { day: 'desc' },
        });
        if (!open) throw conflict('not_in', 'You are not checked in.');
        await tx.attendanceDay.update({ where: { id: open.id }, data: { outAt: now } });
      }
      return { action, at: now.toISOString() };
    });
  }

  async today(employeeId: string) {
    const d = await this.prisma.attendanceDay.findUnique({
      where: { employeeId_day: { employeeId, day: dayDate(todayIst()) } },
    });
    return { in: d?.inAt.toISOString() ?? null, out: d?.outAt?.toISOString() ?? null };
  }

  async month(
    by: Person,
    q: { month?: string | undefined; employeeId?: string | undefined },
  ): Promise<AttendanceView> {
    const id = q.employeeId ?? selfId(by);
    const e = await this.prisma.employee.findUnique({ where: { id } });
    if (!e) throw missing('employee');
    if (id !== by.employeeId && !covers(await this.scopes.of(by, 'people.time.manage'), e))
      throw forbidden();
    const today = todayIst();
    const month = q.month ?? today.slice(0, 7);
    const first = `${month}-01`;
    const last = isoDay(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)));
    const [cal, worked, leave] = await Promise.all([
      this.calendar(this.prisma, first, last),
      this.prisma.attendanceDay.findMany({
        where: { employeeId: id, day: { gte: dayDate(first), lte: dayDate(last) } },
      }),
      this.prisma.leaveRequest.findMany({
        where: {
          employeeId: id,
          status: 'approved',
          fromDay: { lte: dayDate(last) },
          toDay: { gte: dayDate(first) },
        },
      }),
    ]);
    // Nothing is missing from before they joined or could check in here, or after they left.
    const added = todayIst(e.createdAt);
    const joined = isoDayOr(e.joiningDate);
    const start = joined && joined > added ? joined : added;
    const end = e.leftOn ? isoDay(e.leftOn) : last;
    const records = new Map(worked.map((w) => [isoDay(w.day), w]));
    const days = range(first, last)
      .filter((d) => records.has(d) || (d >= start && d <= end))
      .map((d): AttendanceDayView => {
        const w = records.get(d);
        const off = leave.find((l) => isoDay(l.fromDay) <= d && d <= isoDay(l.toDay));
        const holiday = cal.holiday(d);
        const kind = w
          ? 'worked'
          : holiday
            ? 'holiday'
            : !cal.works(d)
              ? 'day_off'
              : off
                ? 'leave'
                : d < today
                  ? 'missing'
                  : 'future';
        return {
          day: d,
          kind,
          in: w?.inAt.toISOString() ?? null,
          out: w?.outAt?.toISOString() ?? null,
          minutes: w?.outAt ? minutes(w.inAt, w.outAt) : null,
          mode: w?.mode ?? null,
          note: w?.corrected ? 'Corrected' : holiday,
        };
      });
    const count = (k: AttendanceDayView['kind']) => days.filter((d) => d.kind === k).length;
    return {
      employee: { id: e.id, name: e.name },
      month,
      today: await this.today(id),
      days,
      totals: {
        worked: count('worked'),
        minutes: days.reduce((a, d) => a + (d.minutes ?? 0), 0),
        leave: count('leave'),
        missing: count('missing'),
        workdays: days.filter((d) => cal.works(d.day) && d.day <= today).length,
      },
    };
  }

  async teamToday(by: Person): Promise<AttendanceToday> {
    const scope = await this.scopes.of(by, 'people.time.manage');
    const day = dayDate(todayIst());
    const people = await this.prisma.employee.findMany({
      where: { AND: [CURRENT, inScope(scope)] },
      orderBy: { name: 'asc' },
      take: 500,
      select: {
        id: true,
        name: true,
        department: named,
        attendance: { where: { day } },
        leave: {
          where: { status: 'approved', fromDay: { lte: day }, toDay: { gte: day } },
          select: { id: true },
        },
      },
    });
    return {
      rows: people.map((p) => {
        const w = p.attendance[0];
        return {
          employee: { id: p.id, name: p.name, department: p.department?.name ?? null },
          state: w ? (w.outAt ? 'finished' : 'in') : p.leave.length > 0 ? 'leave' : 'not_yet',
          in: w?.inAt.toISOString() ?? null,
          out: w?.outAt?.toISOString() ?? null,
          mode: w?.mode ?? null,
        };
      }),
    };
  }

  async fixes(by: Person): Promise<AttendanceFixView[]> {
    const scope = await this.scopes.of(by, 'people.time.manage');
    const rows = await this.prisma.attendanceFix.findMany({
      where: {
        OR: [
          ...(by.employeeId ? [{ employeeId: by.employeeId }] : []),
          { employee: inScope(scope) },
        ],
      },
      include: { employee: { select: { id: true, name: true, departmentId: true } } },
      orderBy: { id: 'desc' },
      take: 60,
    });
    return rows.map((r) => ({
      id: r.id,
      employee: { id: r.employee.id, name: r.employee.name },
      day: isoDay(r.day),
      in: r.inAt.toISOString(),
      out: r.outAt.toISOString(),
      mode: r.mode,
      note: r.note,
      status: r.status as AttendanceFixView['status'],
      decisionNote: r.decisionNote,
      mayDecide:
        r.status === 'pending' && r.employeeId !== by.employeeId && covers(scope, r.employee),
    }));
  }

  askFix(by: Person, input: z.output<typeof attendanceFixSchema>) {
    const employeeId = selfId(by);
    const today = todayIst();
    if (input.day > today || input.day < addDays(today, -45))
      throw conflict('bad_day', 'Choose a day in the last 45 days.');
    const at = (t: string) => new Date(`${input.day}T${t}:00+05:30`);
    if (at(input.out) > new Date()) throw conflict('bad_time', 'That time has not come yet.');
    return this.notices.change(by.userId, async (tx, tell) => {
      await lockPerson(tx, employeeId);
      const day = dayDate(input.day);
      if (await tx.attendanceFix.findFirst({ where: { employeeId, day, status: 'pending' } }))
        throw conflict('already', 'You already asked for this day. Wait for the answer.');
      const f = await tx.attendanceFix.create({
        data: {
          employeeId,
          day,
          inAt: at(input.in),
          outAt: at(input.out),
          mode: input.mode,
          note: input.note,
        },
        include: { employee: true },
      });
      tell(await this.notices.deciders(tx, 'people.time.manage', f.employee), {
        kind: 'leave',
        title: `${f.employee.name} asks for an attendance correction`,
        body: input.day,
        href: '/people/attendance',
      });
      return { id: f.id };
    });
  }

  decideFix(by: Person, id: string, approve: boolean, note: string | null) {
    if (!approve && !note) throw conflict('note_needed', 'Say why, so they know what to do.');
    return this.notices.change(by.userId, async (tx, tell) => {
      const f = await tx.attendanceFix.findUnique({ where: { id }, include: { employee: true } });
      await this.mayDecide(by, f?.employee);
      await lockPerson(tx, f!.employeeId);
      const { count } = await tx.attendanceFix.updateMany({
        where: { id, status: 'pending' },
        data: {
          status: approve ? 'approved' : 'rejected',
          decidedById: by.userId,
          decidedAt: new Date(),
          decisionNote: note,
        },
      });
      if (count === 0) throw conflict('decided', 'Someone already decided this one.');
      if (approve) {
        const data = { inAt: f!.inAt, outAt: f!.outAt, mode: f!.mode, corrected: true };
        await tx.attendanceDay.upsert({
          where: { employeeId_day: { employeeId: f!.employeeId, day: f!.day } },
          create: { employeeId: f!.employeeId, day: f!.day, ...data },
          update: data,
        });
      }
      tell(f!.employee.userId, {
        kind: 'leave',
        title: `Attendance correction ${approve ? 'approved' : 'not approved'}`,
        body: note ?? isoDay(f!.day),
        href: '/people/attendance',
      });
      return { id };
    });
  }

  /** Nobody decides about themselves; the same answer for "not there" and "not yours". */
  private async mayDecide(
    by: Person,
    e: { id: string; departmentId: string | null } | undefined,
  ): Promise<void> {
    if (e && e.id === by.employeeId) throw forbidden("You can't decide on your own request.");
    if (!e || !covers(await this.scopes.of(by, 'people.time.manage'), e)) throw missing('request');
  }

  // ───────────────────────────── Leave ─────────────────────────────

  private async leaveViews(by: Person, scope: Scope, rows: LeaveRow[]): Promise<LeaveView[]> {
    const names = await this.rows.staffNames(rows.map((r) => r.decidedById));
    return rows.map((r) => {
      const mine = r.employeeId === by.employeeId;
      const decides = !mine && covers(scope, r.employee);
      return {
        id: r.id,
        employee: { id: r.employee.id, name: r.employee.name },
        type: r.type.name,
        from: isoDay(r.fromDay),
        to: isoDay(r.toDay),
        days: r.days.toNumber(),
        status: r.status,
        reason: mine || decides ? r.reason : null,
        file: mine || decides ? r.file : null,
        decidedByName: r.decidedById ? (names.get(r.decidedById) ?? null) : null,
        decisionNote: r.decisionNote,
        createdAt: r.createdAt.toISOString(),
        mayDecide: decides && r.status === 'pending',
      };
    });
  }

  private async taken(tx: Tx, employeeId: string, year: number) {
    const rows = await tx.leaveRequest.findMany({
      where: {
        employeeId,
        status: { in: ['approved', 'pending'] },
        fromDay: { gte: dayDate(`${year}-01-01`), lte: dayDate(`${year}-12-31`) },
      },
      select: { typeId: true, status: true, days: true },
    });
    return (typeId: string, status: 'approved' | 'pending') =>
      rows
        .filter((r) => r.typeId === typeId && r.status === status)
        .reduce((a, r) => a + r.days.toNumber(), 0);
  }

  async mine(by: Person): Promise<MyLeave> {
    const employeeId = selfId(by);
    const year = Number(todayIst().slice(0, 4));
    const [types, taken, requests] = await Promise.all([
      this.prisma.leaveType.findMany({
        where: { active: true },
        orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
      }),
      this.taken(this.prisma, employeeId, year),
      this.prisma.leaveRequest.findMany({
        where: { employeeId },
        include: leaveInclude,
        orderBy: { id: 'desc' },
        take: 50,
      }),
    ]);
    return {
      year,
      balances: types.map((t) => {
        const used = taken(t.id, 'approved');
        const waiting = taken(t.id, 'pending');
        const yearlyDays = t.yearlyDays?.toNumber() ?? null;
        return {
          type: { id: t.id, name: t.name, yearlyDays, paid: t.paid, active: t.active },
          used,
          waiting,
          left: yearlyDays === null ? null : yearlyDays - used - waiting,
        };
      }),
      requests: await this.leaveViews(by, { all: false, departments: [], team: [] }, requests),
    };
  }

  async team(by: Person): Promise<LeaveView[]> {
    const scope = await this.scopes.of(by, 'people.time.manage');
    const rows = await this.prisma.leaveRequest.findMany({
      where: {
        employee: {
          AND: [inScope(scope), ...(by.employeeId ? [{ id: { not: by.employeeId } }] : [])],
        },
        OR: [
          { status: 'pending' },
          { status: 'approved', toDay: { gte: dayDate(addDays(todayIst(), -30)) } },
        ],
      },
      include: leaveInclude,
      orderBy: [{ status: 'asc' }, { fromDay: 'asc' }],
      take: 200,
    });
    return this.leaveViews(by, scope, rows);
  }

  ask(by: Person, input: z.output<typeof leaveInputSchema>) {
    const employeeId = selfId(by);
    if (input.from.slice(0, 4) !== input.to.slice(0, 4))
      throw conflict('two_years', 'Ask for the days of each year separately.');
    if (input.from < addDays(todayIst(), -30))
      throw conflict('too_old', 'Ask within 30 days of the leave.');
    return this.notices.change(by.userId, async (tx, tell) => {
      await lockPerson(tx, employeeId);
      const type = await tx.leaveType.findUnique({ where: { id: input.typeId } });
      if (!type?.active) throw missing('leave type');
      const cal = await this.calendar(tx, input.from, input.to);
      const days = range(input.from, input.to).filter(cal.works).length * (input.halfDay ? 0.5 : 1);
      if (days === 0) throw conflict('no_workday', 'There is no working day in these dates.');
      const clash = await tx.leaveRequest.findFirst({
        where: {
          employeeId,
          status: { in: ['pending', 'approved'] },
          fromDay: { lte: dayDate(input.to) },
          toDay: { gte: dayDate(input.from) },
        },
      });
      if (clash) throw conflict('overlap', 'You already asked for leave on one of these days.');
      if (type.yearlyDays !== null) {
        const taken = await this.taken(tx, employeeId, Number(input.from.slice(0, 4)));
        const left =
          type.yearlyDays.toNumber() - taken(type.id, 'approved') - taken(type.id, 'pending');
        if (days > left)
          throw conflict('no_balance', `You have ${Math.max(left, 0)} days of ${type.name} left.`);
      }
      if (input.fileId) await this.files.takeTx(tx, by.userId, [input.fileId]);
      const r = await tx.leaveRequest.create({
        data: {
          employeeId,
          typeId: type.id,
          fromDay: dayDate(input.from),
          toDay: dayDate(input.to),
          halfDay: input.halfDay,
          days,
          reason: input.reason,
          ...(input.fileId ? { file: { connect: { id: input.fileId } } } : {}),
        },
        include: { employee: true },
      });
      tell(await this.notices.deciders(tx, 'people.time.manage', r.employee), {
        kind: 'leave',
        title: `${r.employee.name} asks for leave`,
        // The reason stays on the page behind the permission.
        body: `${input.from} to ${input.to}`,
        href: '/people/leave',
      });
      return { id: r.id, days };
    });
  }

  cancel(by: Person, id: string) {
    const employeeId = selfId(by);
    return this.notices.change(by.userId, async (tx, tell) => {
      await lockPerson(tx, employeeId);
      const r = await tx.leaveRequest.findUnique({ where: { id }, include: { employee: true } });
      if (!r || r.employeeId !== employeeId) throw missing('request');
      const ahead = isoDay(r.fromDay) > todayIst();
      if (r.status !== 'pending' && !(r.status === 'approved' && ahead))
        throw conflict('too_late', 'It has started or was already decided.');
      await tx.leaveRequest.update({ where: { id }, data: { status: 'cancelled' } });
      if (r.status === 'approved')
        tell(await this.notices.deciders(tx, 'people.time.manage', r.employee), {
          kind: 'leave',
          title: `${r.employee.name} cancelled their leave`,
          body: `${isoDay(r.fromDay)} to ${isoDay(r.toDay)}`,
          href: '/people/leave',
        });
      return { id };
    });
  }

  decide(by: Person, id: string, approve: boolean, note: string | null) {
    if (!approve && !note) throw conflict('note_needed', 'Say why, so they know what to do.');
    return this.notices.change(by.userId, async (tx, tell) => {
      const r = await tx.leaveRequest.findUnique({ where: { id }, include: { employee: true } });
      await this.mayDecide(by, r?.employee);
      await lockPerson(tx, r!.employeeId);
      const { count } = await tx.leaveRequest.updateMany({
        where: { id, status: 'pending' },
        data: {
          status: approve ? 'approved' : 'rejected',
          decidedById: by.userId,
          decidedAt: new Date(),
          decisionNote: note,
        },
      });
      if (count === 0) throw conflict('decided', 'This request is no longer waiting.');
      tell(r!.employee.userId, {
        kind: 'leave',
        title: `Leave ${approve ? 'approved' : 'not approved'}`,
        body: note ?? `${isoDay(r!.fromDay)} to ${isoDay(r!.toDay)}`,
        href: '/people/leave',
      });
      return { id };
    });
  }

  /** The leave this person is on today, in words; null when they are not. */
  async onLeave(employeeId: string): Promise<string | null> {
    const day = dayDate(todayIst());
    const r = await this.prisma.leaveRequest.findFirst({
      where: { employeeId, status: 'approved', fromDay: { lte: day }, toDay: { gte: day } },
      include: { type: { select: { name: true } } },
    });
    return r && `${r.type.name}${r.halfDay ? ', half day' : ''}`;
  }

  /** Whether someone may open the document of a request. */
  async mayOpen(by: Person, leaveId: string): Promise<boolean> {
    const r = await this.prisma.leaveRequest.findUnique({
      where: { id: leaveId },
      include: { employee: { select: { id: true, departmentId: true } } },
    });
    if (!r) return false;
    if (r.employeeId === by.employeeId) return true;
    return covers(await this.scopes.of(by, 'people.time.manage'), r.employee);
  }
}
