import { Injectable } from '@nestjs/common';
import {
  type Access,
  type Grant,
  LEFT_STATUSES,
  permissionSchema,
  type StaffRole,
} from '@xatu/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * What the signed-in person may do, read from the database on every request, so a permission
 * taken away stops at once. Two sources: what a super admin gave them, and the department they
 * head (they see the records of the people in it).
 */
@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  async of(userId: string, role: StaffRole | null): Promise<Access> {
    const e = await this.prisma.employee.findFirst({
      where: { userId, status: { notIn: [...LEFT_STATUSES] } },
      select: {
        id: true,
        permissions: { select: { permission: true, departmentId: true } },
        headOf: { where: { active: true }, select: { id: true } },
      },
    });
    if (!e) return { role, employeeId: null, grants: [] };
    const given = e.permissions.flatMap((p): Grant[] => {
      // A key this version doesn't know opens nothing.
      const known = permissionSchema.safeParse(p.permission);
      return known.success ? [{ permission: known.data, departmentId: p.departmentId }] : [];
    });
    const headed = e.headOf.map((d): Grant => ({
      permission: 'people.records.view',
      departmentId: d.id,
    }));
    return { role, employeeId: e.id, grants: [...given, ...headed] };
  }
}
