import { Injectable } from '@nestjs/common';
import {
  type EmployeeDetail,
  type EmployeeInput,
  type employeeAccessInputSchema,
  type employeeSearchSchema,
  type EmployeePrivate,
  type EmployeeRow,
  type EmployeeStatus,
  type Grant,
  hasLeft,
  LEFT_STATUSES,
  type PeopleOverview,
  type Permission,
  todayIst,
} from '@xatu/shared';
import type { z } from 'zod';
import type { Employee, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { endSessionsTx, forbidden, StaffService } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { NoticesService } from './notices.service.js';
import {
  cardInclude,
  type CardRow,
  conflict,
  CURRENT,
  dayDate,
  isoDayOr,
  lockOrg,
  missing,
  type Tx,
  unique,
} from './shared.js';

const PAGE = 50;
const DAY_MS = 86_400_000;

/** Contact details in the audit log: enough to see that they changed, not what they are. */
const masked = (v: string | null) => (v ? `…${v.slice(-4)}` : null);
const forAudit = (e: Employee) => ({
  code: e.code,
  name: e.name,
  phone: masked(e.phone),
  email: masked(e.email),
  founderStatus: e.founderStatus,
  designationId: e.designationId,
  departmentId: e.departmentId,
  joiningDate: isoDayOr(e.joiningDate),
  employmentType: e.employmentType,
  workLocation: e.workLocation,
});

/** The departments whose records this person may open: 'all', or a list (maybe empty). */
function recordScope(by: Person): 'all' | string[] {
  const whole = (p: Permission) =>
    by.grants.some((g) => g.permission === p && g.departmentId === null);
  if (by.role === 'super_admin' || whole('people.records.view') || whole('people.records.manage'))
    return 'all';
  return by.grants.flatMap((g) =>
    g.permission === 'people.records.view' && g.departmentId ? [g.departmentId] : [],
  );
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    private readonly rows: AdminRowsService,
    private readonly files: FilesService,
    private readonly notices: NoticesService,
  ) {}

  private seesRecord(by: Person, e: { id: string; departmentId: string | null }): boolean {
    if (e.id === by.employeeId) return true;
    const scope = recordScope(by);
    return scope === 'all' || (!!e.departmentId && scope.includes(e.departmentId));
  }

  private async row(by: Person, e: CardRow): Promise<EmployeeRow> {
    const own: EmployeePrivate = {
      email: e.email,
      phone: e.phone,
      joiningDate: isoDayOr(e.joiningDate),
      employmentType: e.employmentType,
      status: e.status,
      createdAt: e.createdAt.toISOString(),
    };
    const [card] = await this.files.cards([e]);
    return { ...card!, private: this.seesRecord(by, e) ? own : null };
  }

  async list(
    by: Person,
    q: z.output<typeof employeeSearchSchema>,
  ): Promise<{ items: EmployeeRow[]; nextCursor: string | null }> {
    const scope = recordScope(by);
    const and: Prisma.EmployeeWhereInput[] = [];
    if (q.show === 'left') {
      // Who left is part of the record, not of the directory.
      if (scope !== 'all' && scope.length === 0) throw forbidden();
      and.push({ status: { in: [...LEFT_STATUSES] } });
      if (scope !== 'all') and.push({ departmentId: { in: scope } });
    } else and.push(CURRENT);
    if (q.departmentId)
      and.push({
        OR: [
          { departmentId: q.departmentId },
          { extraDepartments: { some: { departmentId: q.departmentId } } },
        ],
      });
    if (q.q) {
      const has = { contains: q.q, mode: 'insensitive' } as const;
      const or: Prisma.EmployeeWhereInput[] = [
        { name: has },
        { code: has },
        { designation: { name: has } },
      ];
      // Searching by phone would tell whose number it is.
      if (scope === 'all') or.push({ phone: { contains: q.q.replace(/\s/g, '') } }, { email: has });
      and.push({ OR: or });
    }
    const found = await this.prisma.employee.findMany({
      where: { AND: and },
      include: cardInclude,
      orderBy: { id: 'asc' },
      take: PAGE + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const items = found.slice(0, PAGE);
    return {
      items: await Promise.all(items.map((e) => this.row(by, e))),
      nextCursor: found.length > PAGE ? items.at(-1)!.id : null,
    };
  }

  async one(by: Person, id: string): Promise<EmployeeDetail> {
    const e = await this.prisma.employee.findUnique({
      where: { id },
      include: {
        ...cardInclude,
        reports: {
          where: CURRENT,
          orderBy: { code: 'asc' },
          select: {
            id: true,
            code: true,
            name: true,
            designation: { select: { name: true } },
          },
        },
        headOf: { where: { active: true }, select: { id: true, name: true } },
        permissions: {
          orderBy: [{ permission: 'asc' }, { createdAt: 'asc' }],
          include: { department: { select: { name: true } } },
        },
        user: { select: { staffMember: { select: { active: true, role: true } } } },
      },
    });
    if (!e || (hasLeft(e.status) && !this.seesRecord(by, e))) throw missing('employee');
    const isMe = e.id === by.employeeId;
    const all = recordScope(by) === 'all';
    if (!isMe && this.seesRecord(by, e))
      await this.staff.audit(this.prisma, {
        adminId: by.userId,
        action: 'employee.view',
        targetType: 'employee',
        targetId: id,
        before: null,
        after: null,
        reason: 'Opened the employee record',
      });
    const member = e.user?.staffMember;
    const history = all
      ? await this.rows.audit(
          await this.prisma.adminAuditLog.findMany({
            where: {
              targetType: 'employee',
              targetId: id,
              NOT: { action: { endsWith: '.view' } },
            },
            orderBy: { id: 'desc' },
            take: 20,
          }),
        )
      : null;
    return {
      ...(await this.row(by, e)),
      isMe,
      reports: e.reports.map((r) => ({ ...r, designation: r.designation?.name ?? null })),
      heads: e.headOf,
      access:
        isMe || by.role === 'super_admin'
          ? {
              signIn: member ? (member.active ? 'on' : 'off') : 'never',
              marketplaceRole: member?.active ? member.role : null,
              grants: e.permissions.map((p) => ({
                permission: p.permission as Permission,
                departmentId: p.departmentId,
                departmentName: p.department?.name ?? null,
              })),
            }
          : null,
      history:
        history?.map((h) => ({
          id: h.id,
          action: h.action,
          by: h.adminName,
          reason: h.reason,
          at: h.createdAt,
        })) ?? null,
    };
  }

  async overview(by: Person): Promise<PeopleOverview> {
    const scope = recordScope(by);
    const people = await this.prisma.employee.findMany({
      where: scope === 'all' ? {} : { departmentId: { in: scope } },
      select: {
        status: true,
        employmentType: true,
        joiningDate: true,
        phone: true,
        managerId: true,
        designationId: true,
        founderStatus: true,
        department: { select: { id: true, name: true } },
        user: { select: { staffMember: { select: { active: true } } } },
      },
    });
    const here = people.filter((p) => !hasLeft(p.status));
    const tally = <K>(keys: K[]) => {
      const m = new Map<K, number>();
      for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
      return [...m].sort((a, b) => b[1] - a[1]);
    };
    const names = new Map(
      here.flatMap((p) => (p.department ? [[p.department.id, p.department.name]] : [])),
    );
    const monthAgo = Date.now() - 30 * DAY_MS;
    return {
      headcount: here.length,
      joinedLast30Days: here.filter(
        (p) =>
          p.joiningDate &&
          p.joiningDate.getTime() >= monthAgo &&
          p.joiningDate.getTime() <= Date.now(),
      ).length,
      left: people.length - here.length,
      withSignIn: here.filter((p) => p.user?.staffMember?.active).length,
      byDepartment: tally(here.flatMap((p) => (p.department ? [p.department.id] : []))).map(
        ([id, n]) => ({ id, name: names.get(id)!, people: n }),
      ),
      byStatus: tally(here.map((p) => p.status)).map(([status, n]) => ({ status, people: n })),
      byType: tally(here.map((p) => p.employmentType)).map(([type, n]) => ({ type, people: n })),
      missing: {
        phone: here.filter((p) => !p.phone).length,
        joiningDate: here.filter((p) => !p.joiningDate).length,
        // A founder may report to nobody.
        manager: here.filter((p) => !p.managerId && !p.founderStatus).length,
        designation: here.filter((p) => !p.designationId).length,
      },
    };
  }

  // ───────────────────────────── Changes ─────────────────────────────

  /** Someone else's record, or anyone's for a super admin. Locked for the rest of the change. */
  private async target(tx: Tx, by: Person, id: string): Promise<Employee> {
    await lockOrg(tx);
    const e = await tx.employee.findUnique({ where: { id } });
    if (!e) throw missing('employee');
    if (e.id === by.employeeId && by.role !== 'super_admin')
      throw forbidden("You can't change your own record. Ask someone else who may.");
    return e;
  }

  /** New choices must exist and be open; what someone already has may stay. */
  private async checkRefs(tx: Tx, input: EmployeeInput, before: Employee | null, id?: string) {
    const had = id
      ? await tx.employee.findUniqueOrThrow({
          where: { id },
          select: { extraDepartments: true, extraDesignations: true },
        })
      : null;
    const oldDepts = [
      before?.departmentId,
      ...(had?.extraDepartments.map((d) => d.departmentId) ?? []),
    ];
    const oldTitles = [
      before?.designationId,
      ...(had?.extraDesignations.map((d) => d.designationId) ?? []),
    ];
    const depts = [input.departmentId, ...input.extraDepartmentIds].filter(
      (d): d is string => !!d && !oldDepts.includes(d),
    );
    const titles = [input.designationId, ...input.extraDesignationIds].filter(
      (d): d is string => !!d && !oldTitles.includes(d),
    );
    const [d, t] = await Promise.all([
      tx.department.count({ where: { id: { in: depts }, active: true } }),
      tx.designation.count({ where: { id: { in: titles }, active: true } }),
    ]);
    if (d !== new Set(depts).size) throw missing('department');
    if (t !== new Set(titles).size) throw missing('designation');
  }

  private data(input: EmployeeInput) {
    return {
      name: input.name,
      email: input.email?.toLowerCase() ?? null,
      phone: input.phone,
      founderStatus: input.founderStatus,
      designationId: input.designationId,
      departmentId: input.departmentId,
      responsibilities: input.responsibilities,
      joiningDate: input.joiningDate ? dayDate(input.joiningDate) : null,
      employmentType: input.employmentType,
      workLocation: input.workLocation,
    };
  }

  private async setExtras(tx: Tx, employeeId: string, input: EmployeeInput) {
    await tx.employeeDesignation.deleteMany({ where: { employeeId } });
    await tx.employeeDepartment.deleteMany({ where: { employeeId } });
    await tx.employeeDesignation.createMany({
      data: input.extraDesignationIds.map((designationId) => ({ employeeId, designationId })),
    });
    await tx.employeeDepartment.createMany({
      data: input.extraDepartmentIds.map((departmentId) => ({ employeeId, departmentId })),
    });
  }

  async create(
    by: Person,
    input: EmployeeInput,
  ): Promise<{ id: string; code: string; name: string }> {
    return unique(
      this.notices.change(by.userId, async (tx) => {
        await lockOrg(tx);
        await this.checkRefs(tx, input, null);
        const [seq] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('employee_code_seq') AS n`;
        const code = `VAR-EMP-${String(seq!.n).padStart(4, '0')}`;
        const e = await tx.employee.create({ data: { code, ...this.data(input) } });
        await this.setExtras(tx, e.id, input);
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'employee.created',
          targetType: 'employee',
          targetId: e.id,
          before: null,
          after: {
            ...forAudit(e),
            extraDesignationIds: input.extraDesignationIds,
            extraDepartmentIds: input.extraDepartmentIds,
          },
          reason: input.reason,
        });
        return { id: e.id, code: e.code, name: e.name };
      }),
      'Another employee already has this phone number.',
    );
  }

  async update(
    by: Person,
    id: string,
    input: EmployeeInput,
  ): Promise<{ id: string; code: string; name: string }> {
    return unique(
      this.notices.change(by.userId, async (tx) => {
        const before = await this.target(tx, by, id);
        await this.checkRefs(tx, input, before, id);
        const data = this.data(input);
        const newPhone = data.phone !== before.phone;
        if (newPhone && before.userId) {
          const member = await tx.staffMember.findUnique({ where: { userId: before.userId } });
          if (member?.active)
            throw conflict(
              'has_sign_in',
              'They sign in with this phone number. Turn their sign-in off first, then change it.',
            );
        }
        // A new number is a new sign-in, and what this record may do would go with it.
        if (newPhone && by.role !== 'super_admin') {
          const [permissions, heads] = await Promise.all([
            tx.employeePermission.count({ where: { employeeId: id } }),
            tx.department.count({ where: { headId: id } }),
          ]);
          if (permissions + heads > 0)
            throw forbidden(
              'They have permissions, so only a super admin can change their number.',
            );
        }
        const after = await tx.employee.update({
          where: { id },
          // A new number is a new sign-in: the old account is let go.
          data: { ...data, ...(newPhone ? { userId: null } : {}) },
        });
        await this.setExtras(tx, id, input);
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'employee.changed',
          targetType: 'employee',
          targetId: id,
          before: forAudit(before),
          after: {
            ...forAudit(after),
            extraDesignationIds: input.extraDesignationIds,
            extraDepartmentIds: input.extraDepartmentIds,
          },
          reason: input.reason,
        });
        return { id, code: after.code, name: after.name };
      }),
      'Another employee already has this phone number.',
    );
  }

  /**
   * Changes the employment status. Leaving also ends their sign-in, their permissions and any
   * department they head, at once; the record stays. Coming back gives none of that back.
   */
  setStatus(by: Person, id: string, status: EmployeeStatus, reason: string) {
    return this.notices.change(by.userId, (tx) => this.setStatusTx(tx, by, id, status, reason));
  }

  async setStatusTx(tx: Tx, by: Person, id: string, status: EmployeeStatus, reason: string) {
    const before = await this.target(tx, by, id);
    if (id === by.employeeId)
      throw forbidden("You can't change your own employment status. Ask another super admin.");
    if (before.status === status)
      throw conflict('no_change', 'They already have this status. Nothing was changed.');
    let ended = false;
    if (hasLeft(status)) {
      // Also a staff account with their number that was never linked to this record.
      const member = await tx.staffMember.findFirst({
        where: before.userId ? { userId: before.userId } : { user: { phone: before.phone ?? '' } },
      });
      if (member?.active) {
        if (member.role === 'super_admin')
          throw conflict(
            'is_super_admin',
            'A super admin is removed with the staff tool on the server first.',
          );
        if (member.role && by.role !== 'super_admin')
          throw forbidden('They work on the marketplace too. Only a super admin can do this.');
        await tx.staffMember.update({ where: { id: member.id }, data: { active: false } });
        await endSessionsTx(tx, member.id);
        ended = true;
      }
      await tx.taskRepeat.updateMany({ where: { assigneeId: id }, data: { active: false } });
      await tx.employeePermission.deleteMany({ where: { employeeId: id } });
      await tx.department.updateMany({ where: { headId: id }, data: { headId: null } });
    }
    // The notice period is over, whichever way: a later one needs its own resignation. Leaving
    // also closes one nobody has answered yet.
    if (before.status === 'notice_period' || hasLeft(status))
      await tx.resignation.updateMany({
        where: {
          employeeId: id,
          status: { in: hasLeft(status) ? ['submitted', 'accepted'] : ['accepted'] },
        },
        data: { status: 'ended' },
      });
    await tx.employee.update({
      where: { id },
      data: { status, leftOn: hasLeft(status) ? (before.leftOn ?? dayDate(todayIst())) : null },
    });
    await this.staff.audit(tx, {
      adminId: by.userId,
      action: 'employee.status',
      targetType: 'employee',
      targetId: id,
      before: { status: before.status },
      after: { status, signInEnded: ended },
      reason,
    });
    return { id, status, signInEnded: ended };
  }

  /** Someone and everyone above them, up to the top. */
  private async above(tx: Tx, id: string | null): Promise<string[]> {
    if (!id) return [];
    const rows = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE up AS (
        SELECT id, manager_id FROM employees WHERE id = ${id}::uuid
        UNION SELECT e.id, e.manager_id FROM employees e JOIN up u ON e.id = u.manager_id)
      SELECT id::text FROM up`;
    return rows.map((r) => r.id);
  }

  async setManager(by: Person, id: string, managerId: string | null, reason: string) {
    return this.notices.change(by.userId, async (tx) => {
      const before = await this.target(tx, by, id);
      const above = await this.above(tx, managerId);
      if (above.includes(id))
        throw conflict('circle', 'That would be a circle: this person is above the one chosen.');
      if (managerId) {
        const m = await tx.employee.findUnique({ where: { id: managerId } });
        if (!m || hasLeft(m.status)) throw missing('employee');
      }
      // Leading someone, also through others, opens their leave and tasks: nobody gives that to
      // themselves. Moving people who are already below them is fine.
      if (
        by.role !== 'super_admin' &&
        by.employeeId &&
        above.includes(by.employeeId) &&
        !(await this.above(tx, before.managerId)).includes(by.employeeId)
      )
        throw forbidden('Ask a super admin to let people report to you.');
      await tx.employee.update({ where: { id }, data: { managerId } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'employee.manager',
        targetType: 'employee',
        targetId: id,
        before: { managerId: before.managerId },
        after: { managerId },
        reason,
      });
      return { id, managerId };
    });
  }

  /**
   * Turns console sign-in on or off. On links the account of their phone number (made now if
   * they never used the app); they then sign in with a phone code and set up an authenticator.
   * This never gives or takes a marketplace role: that stays with the staff tool on the server.
   */
  async setAccess(
    by: Person,
    id: string,
    { enabled, phone, reason }: z.output<typeof employeeAccessInputSchema>,
  ) {
    return this.notices.change(by.userId, async (tx) => {
      const e = await this.target(tx, by, id);
      let userId = e.userId;
      if (enabled) {
        if (hasLeft(e.status)) throw conflict('has_left', 'They no longer work here.');
        if (!e.phone) throw conflict('no_phone', 'Add their phone number first.');
        if (e.phone !== phone)
          throw conflict(
            'phone_changed',
            'Their number was changed meanwhile. Open the page again.',
          );
        const user =
          (await tx.user.findUnique({ where: { phone: e.phone } })) ??
          (await tx.user.create({ data: { phone: e.phone, name: e.name } }));
        if (user.status !== 'active' || user.deletedAt || user.deletionRequestedAt)
          throw conflict('account_closed', 'The account with this phone number is closed.');
        const member = await tx.staffMember.findUnique({ where: { userId: user.id } });
        if (!member)
          await tx.staffMember.create({
            data: { userId: user.id, role: null, grantedById: by.userId },
          });
        else if (!member.active)
          // Someone who had a role before comes back without it.
          await tx.staffMember.update({
            where: { id: member.id },
            data: { active: true, role: null, grantedById: by.userId },
          });
        userId = user.id;
        await tx.employee.update({ where: { id }, data: { userId } });
      } else {
        if (id === by.employeeId) throw forbidden("You can't turn off your own sign-in.");
        const member = e.userId
          ? await tx.staffMember.findUnique({ where: { userId: e.userId } })
          : null;
        if (!member?.active) throw conflict('no_change', 'Their sign-in is already off.');
        if (member.role)
          throw conflict(
            'has_staff_role',
            'They have a marketplace role. Remove it with the staff tool on the server.',
          );
        await tx.staffMember.update({ where: { id: member.id }, data: { active: false } });
        await endSessionsTx(tx, member.id);
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: enabled ? 'employee.sign_in_on' : 'employee.sign_in_off',
        targetType: 'employee',
        targetId: id,
        before: null,
        after: { signIn: enabled, userId, phone: masked(e.phone) },
        reason,
      });
      return { id, enabled };
    });
  }

  /** Replaces everything this person may do. Works from their next click. */
  async setPermissions(by: Person, id: string, grants: Grant[], reason: string) {
    return this.notices.change(by.userId, async (tx) => {
      const e = await this.target(tx, by, id);
      if (id === by.employeeId) throw forbidden("You can't change your own permissions.");
      if (hasLeft(e.status)) throw conflict('has_left', 'They no longer work here.');
      const wanted = [
        ...new Map(grants.map((g) => [`${g.permission}:${g.departmentId}`, g])).values(),
      ];
      const depts = [...new Set(wanted.flatMap((g) => (g.departmentId ? [g.departmentId] : [])))];
      if ((await tx.department.count({ where: { id: { in: depts } } })) !== depts.length)
        throw missing('department');
      const plain = { permission: true, departmentId: true } as const;
      const before = await tx.employeePermission.findMany({
        where: { employeeId: id },
        select: plain,
      });
      await tx.employeePermission.deleteMany({ where: { employeeId: id } });
      await tx.employeePermission.createMany({
        data: wanted.map((g) => ({ employeeId: id, grantedById: by.userId, ...g })),
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'employee.permissions',
        targetType: 'employee',
        targetId: id,
        before: { grants: before },
        after: { grants: wanted },
        reason,
      });
      return { id, permissions: wanted.length };
    });
  }
}
