import { Injectable } from '@nestjs/common';
import type { Permission } from '@xatu/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Person } from '../admin/staff.guard.js';

/** Whom a permission reaches: everyone, some departments, and the people below this person. */
export interface Scope {
  all: boolean;
  departments: string[];
  team: string[];
}
/** Reporting to someone gives them these two, for you only. */
const TEAM_PERMISSIONS: readonly Permission[] = ['tasks.manage', 'people.time.manage'];

@Injectable()
export class ScopeService {
  constructor(private readonly prisma: PrismaService) {}

  async of(by: Person, permission: Permission): Promise<Scope> {
    const mine = by.grants.filter((g) => g.permission === permission);
    if (by.role === 'super_admin' || mine.some((g) => g.departmentId === null))
      return { all: true, departments: [], team: [] };
    return {
      all: false,
      departments: mine.flatMap((g) => (g.departmentId ? [g.departmentId] : [])),
      team:
        by.leads && TEAM_PERMISSIONS.includes(permission) ? await this.team(by.employeeId!) : [],
    };
  }

  /** Everyone below someone, however many steps down; never the person. */
  private async team(id: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE below AS (
        SELECT id FROM employees WHERE manager_id = ${id}::uuid
        UNION SELECT e.id FROM employees e JOIN below b ON e.manager_id = b.id)
      SELECT id::text FROM below WHERE id <> ${id}::uuid`;
    return rows.map((r) => r.id);
  }
}

export const covers = (s: Scope, e: { id: string; departmentId: string | null }) =>
  s.all || s.team.includes(e.id) || (!!e.departmentId && s.departments.includes(e.departmentId));
export const isEmpty = (s: Scope) => !s.all && s.departments.length === 0 && s.team.length === 0;
/** The same as `covers`, for a query on employees. */
export const inScope = (s: Scope): Prisma.EmployeeWhereInput =>
  s.all ? {} : { OR: [{ departmentId: { in: s.departments } }, { id: { in: s.team } }] };
