import { HttpStatus, Injectable } from '@nestjs/common';
import type { StaffRole } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type Tx = Prisma.TransactionClient;

/** JSON for audit rows (bigint as strings). */
export function auditJson(v: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x)));
}

/**
 * Staff members and the admin audit log. Owns staff_members and admin_audit_logs. Roles are
 * granted by CLI (audited) until the admin console (prompt 20), which adds TOTP and sessions.
 */
@Injectable()
export class StaffService {
  constructor(private readonly prisma: PrismaService) {}

  async roleOf(userId: string): Promise<StaffRole | null> {
    const s = await this.prisma.staffMember.findUnique({ where: { userId } });
    return s?.active ? s.role : null;
  }

  /** Every staff action is written with what changed and why. */
  async audit(
    tx: Tx,
    input: {
      adminId: string;
      action: string;
      targetType: string;
      targetId: string;
      before: unknown;
      after: unknown;
      reason: string;
    },
  ): Promise<void> {
    await tx.adminAuditLog.create({
      data: {
        adminId: input.adminId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        before: input.before === null ? Prisma.JsonNull : auditJson(input.before),
        after: input.after === null ? Prisma.JsonNull : auditJson(input.after),
        reason: input.reason,
      },
    });
  }

  /**
   * CLI: grants a role. Needs an active super admin (`byPhone`), except for the very first
   * super admin when there is no staff yet. Audited either way.
   */
  async grant(input: { phone: string; role: StaffRole; byPhone?: string; reason: string }) {
    if (!input.reason.trim()) throw new Error('A reason is required');
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { phone: input.phone } });
      if (!user || user.status !== 'active') throw new Error('No active user with that phone');
      const anyStaff = await tx.staffMember.count();
      let byId: string;
      if (anyStaff === 0) {
        if (input.role !== 'super_admin')
          throw new Error('The first staff member must be a super_admin');
        byId = user.id;
      } else {
        const by = input.byPhone
          ? await tx.user.findUnique({
              where: { phone: input.byPhone },
              include: { staffMember: true },
            })
          : null;
        if (!by?.staffMember?.active || by.staffMember.role !== 'super_admin') {
          throw new Error('Only an active super_admin (--by) can grant roles');
        }
        byId = by.id;
      }
      const before = await tx.staffMember.findUnique({ where: { userId: user.id } });
      const after = await tx.staffMember.upsert({
        where: { userId: user.id },
        create: { userId: user.id, role: input.role, grantedById: byId },
        update: { role: input.role, active: true, grantedById: byId },
      });
      await this.audit(tx, {
        adminId: byId,
        action: anyStaff === 0 ? 'staff.bootstrap' : 'staff.grant',
        targetType: 'staff_member',
        targetId: after.id,
        before,
        after,
        reason: input.reason,
      });
      return after;
    });
  }
}

export function forbidden(message = "You don't have access to this."): AppError {
  return new AppError('forbidden', message, HttpStatus.FORBIDDEN);
}
