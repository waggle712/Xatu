import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors.js';
import type { CommissionRuleProposal } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { AdminRowsService } from './admin-rows.service.js';
import type { StaffUser } from './staff.guard.js';
import { forbidden, StaffService } from './staff.service.js';

/** Allowed clock difference between the console and the API for "starts now". */
const START_SKEW_MS = 5 * 60_000;

const view = (p: CommissionRuleProposal) => ({
  id: p.id,
  name: p.name,
  categoryId: p.categoryId,
  rateBps: p.rateBps,
  validFrom: p.validFrom,
  reason: p.reason,
  status: p.status,
  proposedById: p.proposedById,
  decidedById: p.decidedById,
  decidedAt: p.decidedAt,
  decisionReason: p.decisionReason,
  ruleId: p.ruleId,
  createdAt: p.createdAt,
});

/**
 * Commission rule changes (prompt 20): one admin proposes, a different admin approves. Owns
 * commission_rule_proposals; the rule itself is started by orders (which owns commission_rules).
 * The database also refuses an approver equal to the proposer.
 */
@Injectable()
export class AdminCommissionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly staff: StaffService,
    private readonly people: AdminRowsService,
  ) {}

  async list() {
    const [rules, proposals] = await Promise.all([
      this.orders.commissionRules(),
      this.prisma.commissionRuleProposal.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    const names = await this.people.staffNames(
      proposals.flatMap((p) => [p.proposedById, p.decidedById]),
    );
    return {
      rules: rules.map((r) => ({
        id: r.id,
        name: r.name,
        categoryId: r.categoryId,
        rateBps: r.rateBps,
        validFrom: r.validFrom,
        validTo: r.validTo,
      })),
      proposals: proposals.map((p) => ({
        ...view(p),
        proposedByName: names.get(p.proposedById) ?? null,
        decidedByName: p.decidedById ? (names.get(p.decidedById) ?? null) : null,
      })),
    };
  }

  async propose(
    by: StaffUser,
    input: {
      name: string;
      categoryId: string | null;
      rateBps: number;
      validFrom: Date;
      reason: string;
    },
  ) {
    if (input.validFrom.getTime() < Date.now() - START_SKEW_MS) {
      throw new AppError(
        'invalid_start',
        'A change cannot start in the past.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (input.categoryId) {
      const c = await this.prisma.category.findUnique({ where: { id: input.categoryId } });
      if (!c) throw new AppError('category_not_found', 'No such category.', HttpStatus.BAD_REQUEST);
    }
    return this.prisma.$transaction(async (tx) => {
      const p = await tx.commissionRuleProposal.create({
        data: { ...input, proposedById: by.userId },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'commission.propose',
        targetType: 'commission_proposal',
        targetId: p.id,
        before: null,
        after: view(p),
        reason: input.reason,
      });
      return view(p);
    });
  }

  async decide(by: StaffUser, id: string, decision: 'approve' | 'reject', reason: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM commission_rule_proposals WHERE id = ${id}::uuid FOR UPDATE`;
      const before = await tx.commissionRuleProposal.findUnique({ where: { id } });
      if (!before) {
        throw new AppError('proposal_not_found', 'No such proposal.', HttpStatus.NOT_FOUND);
      }
      if (before.status !== 'pending') {
        throw new AppError(
          'proposal_decided',
          'This change was already decided.',
          HttpStatus.CONFLICT,
        );
      }
      if (decision === 'approve' && before.proposedById === by.userId) {
        throw forbidden('A different admin must approve this change.');
      }
      const now = new Date();
      const rule =
        decision === 'approve'
          ? await this.orders.startCommissionRuleTx(tx, {
              name: before.name,
              categoryId: before.categoryId,
              rateBps: before.rateBps,
              // Approved after the planned start: it starts now, never in the past.
              validFrom: before.validFrom > now ? before.validFrom : now,
            })
          : null;
      const after = await tx.commissionRuleProposal.update({
        where: { id },
        data: {
          status: decision === 'approve' ? 'approved' : 'rejected',
          decidedById: by.userId,
          decidedAt: now,
          decisionReason: reason,
          ruleId: rule?.id ?? null,
        },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: decision === 'approve' ? 'commission.approve' : 'commission.reject',
        targetType: 'commission_proposal',
        targetId: id,
        before: view(before),
        after: view(after),
        reason,
      });
      return view(after);
    });
  }
}
