import { HttpStatus, Injectable } from '@nestjs/common';
import type { departmentInputSchema, designationInputSchema, OrgView } from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { cardInclude, conflict, CURRENT, lockOrg, missing, unique } from './shared.js';

/** Departments, designations and the levels of the hierarchy: all of it data, none in code. */
@Injectable()
export class OrgService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly staff: StaffService,
    private readonly files: FilesService,
  ) {}

  /** What every colleague may see: the structure, and who does what. No contact details. */
  async view(): Promise<OrgView> {
    const [levels, departments, designations, people] = await Promise.all([
      this.prisma.orgLevel.findMany({ orderBy: { level: 'asc' } }),
      this.prisma.department.findMany({
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        include: { head: { select: { name: true } } },
      }),
      this.prisma.designation.findMany({
        orderBy: [{ active: 'desc' }, { level: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.employee.findMany({
        where: CURRENT,
        include: cardInclude,
        orderBy: { code: 'asc' },
      }),
    ]);
    const cards = await this.files.cards(people);
    const inDepartment = (id: string) =>
      cards.filter((c) => c.department?.id === id || c.extraDepartments.some((d) => d.id === id));
    const withDesignation = (id: string) =>
      cards.filter((c) => c.designation?.id === id || c.extraDesignations.some((d) => d.id === id));
    return {
      levels: levels.map((l) => ({ level: l.level, name: l.name })),
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        about: d.about,
        active: d.active,
        stages: d.stages,
        membersOnly: d.membersOnly,
        headId: d.headId,
        headName: d.head?.name ?? null,
        people: inDepartment(d.id).length,
      })),
      designations: designations.map((d) => ({
        id: d.id,
        name: d.name,
        level: d.level,
        active: d.active,
        people: withDesignation(d.id).length,
      })),
      people: cards,
    };
  }

  async saveDepartment(
    by: Person,
    id: string | null,
    input: z.output<typeof departmentInputSchema>,
  ): Promise<{ id: string; name: string }> {
    const { reason, ...data } = input;
    return unique(
      this.prisma.$transaction(async (tx) => {
        await lockOrg(tx);
        const before = id ? await tx.department.findUnique({ where: { id } }) : null;
        if (id && !before) throw missing('department');
        const newHead = data.headId !== null && data.headId !== before?.headId;
        // Heading a department opens its people's records and tasks, so it is a permission.
        if (data.headId && (newHead || !before?.active) && by.role !== 'super_admin')
          throw forbidden('Only a super admin can choose the head of a department.');
        if (newHead) {
          const head = await tx.employee.findFirst({ where: { id: data.headId!, ...CURRENT } });
          if (!head) throw missing('employee');
        }
        if (id && !data.active) {
          const people = await tx.employee.count({
            where: {
              ...CURRENT,
              OR: [{ departmentId: id }, { extraDepartments: { some: { departmentId: id } } }],
            },
          });
          if (people > 0)
            throw conflict('in_use', 'Move its people to another department first, then close it.');
        }
        const after = id
          ? await tx.department.update({ where: { id }, data })
          : await tx.department.create({ data });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: id ? 'department.changed' : 'department.created',
          targetType: 'department',
          targetId: after.id,
          before,
          after,
          reason,
        });
        return { id: after.id, name: after.name };
      }),
      'There is already a department with this name.',
    );
  }

  async saveDesignation(
    by: Person,
    id: string | null,
    input: z.output<typeof designationInputSchema>,
  ): Promise<{ id: string; name: string }> {
    const { reason, ...data } = input;
    return unique(
      this.prisma.$transaction(async (tx) => {
        await lockOrg(tx);
        const before = id ? await tx.designation.findUnique({ where: { id } }) : null;
        if (id && !before) throw missing('designation');
        if (!(await tx.orgLevel.findUnique({ where: { level: data.level } })))
          throw missing('level');
        if (id && !data.active) {
          const people = await tx.employee.count({
            where: {
              ...CURRENT,
              OR: [{ designationId: id }, { extraDesignations: { some: { designationId: id } } }],
            },
          });
          if (people > 0)
            throw conflict('in_use', 'Someone has this designation. Change theirs first.');
        }
        const after = id
          ? await tx.designation.update({ where: { id }, data })
          : await tx.designation.create({ data });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: id ? 'designation.changed' : 'designation.created',
          targetType: 'designation',
          targetId: after.id,
          before,
          after,
          reason,
        });
        return { id: after.id, name: after.name };
      }),
      'There is already a designation with this name.',
    );
  }

  /** Renames a level, or adds it. */
  async saveLevel(
    by: Person,
    level: number,
    name: string,
    reason: string,
  ): Promise<{ level: number; name: string }> {
    if (level < 1 || level > 20)
      throw new AppError('invalid_level', 'Levels go from 1 to 20.', HttpStatus.BAD_REQUEST);
    return this.prisma.$transaction(async (tx) => {
      await lockOrg(tx);
      const before = await tx.orgLevel.findUnique({ where: { level } });
      const after = await tx.orgLevel.upsert({
        where: { level },
        create: { level, name },
        update: { name },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'org_level.saved',
        targetType: 'org_level',
        targetId: String(level),
        before,
        after,
        reason,
      });
      return { level: after.level, name: after.name };
    });
  }
}
