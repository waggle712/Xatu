import { Injectable } from '@nestjs/common';
import {
  type Access,
  type Grant,
  HEAD_PERMISSIONS,
  LEFT_STATUSES,
  permissionSchema,
  type StaffRole,
} from '@xatu/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * What the signed-in person may do, read from the database on every request, so a permission
 * taken away stops at once: what a super admin gave them, what heading a department gives
 * (HEAD_PERMISSIONS, for that department), and whether anyone reports to them.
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
        reports: {
          where: { status: { notIn: [...LEFT_STATUSES] } },
          take: 1,
          select: { id: true },
        },
      },
    });
    if (!e) return { role, employeeId: null, leads: false, grants: [] };
    const given = e.permissions.flatMap((p): Grant[] => {
      // A key this version doesn't know opens nothing.
      const known = permissionSchema.safeParse(p.permission);
      return known.success ? [{ permission: known.data, departmentId: p.departmentId }] : [];
    });
    const headed = e.headOf.flatMap((d) =>
      HEAD_PERMISSIONS.map((permission): Grant => ({ permission, departmentId: d.id })),
    );
    return {
      role,
      employeeId: e.id,
      leads: e.reports.length > 0,
      grants: [...given, ...headed],
    };
  }
}
