import { Injectable } from '@nestjs/common';
import {
  addDays,
  OPEN_TASKS,
  type ReportKind,
  type reportQuerySchema,
  type ReportView,
  todayIst,
} from '@xatu/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { inScope, ScopeService } from './scope.service.js';
import { dayDate, isoDay, isoDayOr, istStart, named } from './shared.js';

type Query = z.output<typeof reportQuerySchema>;
type Column = ReportView['columns'][number];
const text = (key: string, label: string): Column => ({ key, label });
const num = (key: string, label: string): Column => ({ key, label, number: true });
const WHO = [
  text('code', 'Employee number'),
  text('name', 'Name'),
  text('department', 'Department'),
];
const plain = (v: string | null) =>
  v ? v.charAt(0).toUpperCase() + v.slice(1).replace(/_/g, ' ') : null;

/** A spreadsheet runs a cell that starts like a formula, so such a cell gets a quote before it. */
export function csv(v: Pick<ReportView, 'columns' | 'rows'>): string {
  const cell = (x: string | number | null | undefined) => {
    if (x === null || x === undefined) return '';
    if (typeof x === 'number') return String(x);
    const safe = /^[=+\-@\t\r]/.test(x) ? `'${x}` : x;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [
    v.columns.map((c) => cell(c.label)),
    ...v.rows.map((r) => v.columns.map((c) => cell(r[c.key]))),
  ];
  // The mark at the start makes Excel read Tamil names correctly.
  return `\uFEFF${lines.map((l) => l.join(',')).join('\r\n')}\r\n`;
}

/** Numbers about the team, for the people the reader may see. No contact or medical details. */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly staff: StaffService,
  ) {}

  async run(by: Person, kind: ReportKind, q: Query): Promise<ReportView> {
    const scope = await this.scopes.of(by, 'people.reports.view');
    if (q.departmentId && !scope.all && !scope.departments.includes(q.departmentId))
      throw forbidden();
    const from = dayDate(q.from);
    const to = dayDate(q.to);
    const within = { gte: istStart(q.from), lt: istStart(addDays(q.to, 1)) };
    // Everyone who worked here at some time in the period.
    const people = await this.prisma.employee.findMany({
      where: {
        AND: [
          inScope(scope),
          ...(q.departmentId ? [{ departmentId: q.departmentId }] : []),
          { OR: [{ joiningDate: null }, { joiningDate: { lte: to } }] },
          { OR: [{ leftOn: null }, { leftOn: { gte: from } }] },
        ] satisfies Prisma.EmployeeWhereInput[],
      },
      include: { department: named, designation: named },
      orderBy: { code: 'asc' },
      take: 5000,
    });
    const ids = people.map((p) => p.id);
    const who = (p: (typeof people)[number]) => ({
      code: p.code,
      name: p.name,
      department: p.department?.name ?? null,
    });
    const base = { kind, from: q.from, to: q.to };
    const mine = <T extends { employeeId: string }>(rows: T[], id: string) =>
      rows.filter((r) => r.employeeId === id);

    if (kind === 'headcount')
      return {
        ...base,
        columns: [
          ...WHO,
          text('designation', 'Designation'),
          text('type', 'Employment type'),
          text('status', 'Status'),
          text('joined', 'Joined'),
        ],
        rows: people.map((p) => ({
          ...who(p),
          designation: p.designation?.name ?? null,
          type: plain(p.employmentType),
          status: plain(p.status),
          joined: isoDayOr(p.joiningDate),
        })),
        chart: null,
      };

    if (kind === 'turnover') {
      const moved = people.filter(
        (p) => (p.joiningDate && p.joiningDate >= from) || (p.leftOn && p.leftOn <= to),
      );
      return {
        ...base,
        columns: [...WHO, text('joined', 'Joined'), text('left', 'Left'), text('status', 'Status')],
        rows: moved.map((p) => ({
          ...who(p),
          joined: isoDayOr(p.joiningDate),
          left: isoDayOr(p.leftOn),
          status: plain(p.status),
        })),
        chart: null,
      };
    }

    if (kind === 'tasks') {
      const today = todayIst();
      const tasks = await this.prisma.task.findMany({
        where: {
          assigneeId: { in: ids },
          status: { notIn: ['draft', 'cancelled'] },
          createdAt: { lt: within.lt },
        },
        select: {
          assigneeId: true,
          status: true,
          createdAt: true,
          approvedAt: true,
          submittedAt: true,
          dueOn: true,
        },
      });
      return {
        ...base,
        columns: [
          ...WHO,
          num('given', 'Given'),
          num('approved', 'Approved'),
          num('onTime', 'On time'),
          num('open', 'Open now'),
          num('overdue', 'Overdue now'),
        ],
        rows: people.map((p) => {
          const t = tasks.filter((x) => x.assigneeId === p.id);
          const done = t.filter(
            (x) => x.approvedAt && x.approvedAt >= within.gte && x.approvedAt < within.lt,
          );
          const open = t.filter((x) => (OPEN_TASKS as readonly string[]).includes(x.status));
          return {
            ...who(p),
            given: t.filter((x) => x.createdAt >= within.gte).length,
            approved: done.length,
            onTime: done.filter(
              (x) => x.dueOn && x.submittedAt && todayIst(x.submittedAt) <= isoDay(x.dueOn),
            ).length,
            open: open.length,
            overdue: open.filter((x) => x.dueOn && isoDay(x.dueOn) < today).length,
          };
        }),
        chart: { label: 'Tasks approved', column: 'approved' },
      };
    }

    if (kind === 'points') {
      const entries = await this.prisma.pointEntry.findMany({
        where: { employeeId: { in: ids }, createdAt: within },
        select: { employeeId: true, kind: true, points: true },
      });
      const sum = (rows: typeof entries) => rows.reduce((a, r) => a + r.points, 0);
      return {
        ...base,
        columns: [
          ...WHO,
          num('tasks', 'From tasks'),
          num('corrections', 'Corrections'),
          num('total', 'Total'),
        ],
        rows: people.map((p) => {
          const all = mine(entries, p.id);
          const award = sum(all.filter((e) => e.kind === 'award'));
          return { ...who(p), tasks: award, corrections: sum(all) - award, total: sum(all) };
        }),
        chart: { label: 'Points', column: 'total' },
      };
    }

    if (kind === 'leave') {
      const [types, leave] = await Promise.all([
        this.prisma.leaveType.findMany({ orderBy: [{ createdAt: 'asc' }, { name: 'asc' }] }),
        this.prisma.leaveRequest.findMany({
          where: { employeeId: { in: ids }, status: 'approved', fromDay: { gte: from, lte: to } },
          select: { employeeId: true, typeId: true, days: true },
        }),
      ]);
      const sum = (rows: typeof leave) => rows.reduce((a, r) => a + r.days.toNumber(), 0);
      return {
        ...base,
        columns: [...WHO, ...types.map((t) => num(t.id, t.name)), num('total', 'All days')],
        rows: people.map((p) => {
          const all = mine(leave, p.id);
          return {
            ...who(p),
            ...Object.fromEntries(
              types.map((t) => [t.id, sum(all.filter((l) => l.typeId === t.id))]),
            ),
            total: sum(all),
          };
        }),
        chart: { label: 'Days of leave', column: 'total' },
      };
    }

    const days = await this.prisma.attendanceDay.findMany({
      where: { employeeId: { in: ids }, day: { gte: from, lte: to } },
      select: { employeeId: true, inAt: true, outAt: true, mode: true },
    });
    return {
      ...base,
      columns: [
        ...WHO,
        num('days', 'Days worked'),
        num('hours', 'Hours'),
        num('remote', 'Days remote'),
        num('open', 'No check-out'),
      ],
      rows: people.map((p) => {
        const all = mine(days, p.id);
        const ms = all.reduce(
          (a, d) => a + (d.outAt ? d.outAt.getTime() - d.inAt.getTime() : 0),
          0,
        );
        return {
          ...who(p),
          days: all.length,
          hours: Math.round(ms / 360_000) / 10,
          remote: all.filter((d) => d.mode === 'remote').length,
          open: all.filter((d) => !d.outAt).length,
        };
      }),
      chart: { label: 'Days worked', column: 'days' },
    };
  }

  async download(by: Person, kind: ReportKind, q: Query): Promise<string> {
    const report = await this.run(by, kind, q);
    await this.staff.audit(this.prisma, {
      adminId: by.userId,
      action: 'report.downloaded',
      targetType: 'report',
      targetId: kind,
      before: null,
      after: { ...q, rows: report.rows.length },
      reason: 'Downloaded a report',
    });
    return csv(report);
  }
}
