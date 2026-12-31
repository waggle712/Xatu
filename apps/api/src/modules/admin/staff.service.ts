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

  /** Staff may have a shop of their own; what happens to it is always a colleague's decision. */
  assertNotOwnShop(staff: { userId: string }, ownerId: string): void {
    if (staff.userId === ownerId) {
      throw new AppError(
        'own_shop',
        'This is your own shop. Another staff member has to do this.',
        HttpStatus.FORBIDDEN,
      );
    }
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

  private endSessions(tx: Tx, staffId: string) {
    return endSessionsTx(tx, staffId);
  }

  /** Needs an active super admin; returns their user id. */
  private async superAdmin(tx: Tx, userId: string): Promise<void> {
    const s = await tx.staffMember.findUnique({ where: { userId } });
    if (!s?.active || s.role !== 'super_admin')
      throw new Error('Only an active super_admin can do this');
  }

  /** CLI: removes a staff member's access and ends their sessions. Audited. */
  async deactivate(staffId: string, byUserId: string, reason: string) {
    if (!reason.trim()) throw new Error('A reason is required');
    return this.prisma.$transaction(async (tx) => {
      await this.superAdmin(tx, byUserId);
      const before = await tx.staffMember.findUniqueOrThrow({ where: { id: staffId } });
      const after = await tx.staffMember.update({
        where: { id: staffId },
        data: { active: false },
      });
      await this.endSessions(tx, staffId);
      await this.audit(tx, {
        adminId: byUserId,
        action: 'staff.deactivate',
        targetType: 'staff_member',
        targetId: staffId,
        before,
        after,
        reason,
      });
      return after;
    });
  }

  /** CLI: clears a lost authenticator so the staff member enrols again. Audited. */
  async resetMfa(staffId: string, byUserId: string, reason: string) {
    if (!reason.trim()) throw new Error('A reason is required');
    await this.prisma.$transaction(async (tx) => {
      await this.superAdmin(tx, byUserId);
      const before = await tx.staffMfa.findUnique({ where: { staffId } });
      await tx.staffMfa.deleteMany({ where: { staffId } });
      await this.endSessions(tx, staffId);
      await this.audit(tx, {
        adminId: byUserId,
        action: 'staff.mfa_reset',
        targetType: 'staff_member',
        targetId: staffId,
        before: before ? { confirmedAt: before.confirmedAt } : null,
        after: null,
        reason,
      });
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
      // A role change takes effect at the next sign-in, not mid-session.
      if (before) await this.endSessions(tx, before.id);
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

/** Ends every admin session of a staff member (in the caller's transaction). */
export async function endSessionsTx(tx: Tx, staffId: string): Promise<void> {
  await tx.adminSession.updateMany({
    where: { staffId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export function forbidden(message = "You don't have access to this."): AppError {
  return new AppError('forbidden', message, HttpStatus.FORBIDDEN);
}
