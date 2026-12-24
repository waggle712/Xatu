import { Injectable } from '@nestjs/common';
import {
  type candidateInputSchema,
  type checklistInputSchema,
  type ChecklistView,
  hasLeft,
  type HiringView,
  holds,
  type openingInputSchema,
  type resignationDecideSchema,
  type ResignationView,
  todayIst,
} from '@xatu/shared';
import type { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { NoticesService } from './notices.service.js';
import { PeopleService } from './people.service.js';
import {
  conflict,
  dayDate,
  isoDay,
  isoDayOr,
  missing,
  named,
  selfId,
  type Tx,
  unique,
  lockOrg,
} from './shared.js';

/** Joining and leaving: openings, candidates, checklists and resignations. */
@Injectable()
export class HiringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly people: PeopleService,
    private readonly rows: AdminRowsService,
    private readonly staff: StaffService,
  ) {}

  async view(): Promise<HiringView> {
    const [openings, candidates, checklists] = await Promise.all([
      this.prisma.jobOpening.findMany({
        include: { department: named },
        orderBy: [{ status: 'asc' }, { id: 'desc' }],
        take: 100,
      }),
      this.prisma.candidate.findMany({
        where: { erasedAt: null },
        orderBy: { id: 'desc' },
        take: 500,
      }),
      this.prisma.checklist.findMany({
        include: { employee: named, steps: { orderBy: { position: 'asc' } } },
        orderBy: [{ finishedAt: { sort: 'desc', nulls: 'first' } }, { id: 'desc' }],
        take: 60,
      }),
    ]);
    const names = await this.rows.staffNames(
      checklists.flatMap((c) => c.steps.map((s) => s.doneById)),
    );
    return {
      openings: openings.map((o) => ({
        id: o.id,
        name: o.title,
        about: o.about,
        department: o.department,
        employmentType: o.employmentType,
        wanted: o.wanted,
        status: o.status,
      })),
      candidates: candidates.map((c) => ({
        id: c.id,
        openingId: c.openingId,
        name: c.name,
        email: c.email,
        phone: c.phone,
        stage: c.stage,
        notes: c.notes,
        updatedAt: c.updatedAt.toISOString(),
      })),
      checklists: checklists.map((c): ChecklistView => ({
        id: c.id,
        employee: c.employee,
        kind: c.kind,
        lastDay: isoDayOr(c.lastDay),
        finishedAt: c.finishedAt?.toISOString() ?? null,
        steps: c.steps.map((s) => ({
          id: s.id,
          title: s.title,
          doneAt: s.doneAt?.toISOString() ?? null,
          doneByName: s.doneById ? (names.get(s.doneById) ?? null) : null,
        })),
      })),
    };
  }

  saveOpening(by: Person, id: string | null, input: z.output<typeof openingInputSchema>) {
    return this.notices.change(by.userId, async (tx) => {
      if (
        input.departmentId &&
        !(await tx.department.findUnique({ where: { id: input.departmentId } }))
      )
        throw missing('department');
      const before = id ? await tx.jobOpening.findUnique({ where: { id } }) : null;
      if (id && !before) throw missing('opening');
      const after = id
        ? await tx.jobOpening.update({ where: { id }, data: input })
        : await tx.jobOpening.create({ data: input });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: id ? 'opening.changed' : 'opening.created',
        targetType: 'job_opening',
        targetId: after.id,
        before,
        after,
        reason: 'Recruitment',
      });
      return { id: after.id };
    });
  }

  /** The audit log keeps the stage, never the candidate's name or contact. */
  saveCandidate(by: Person, id: string | null, input: z.output<typeof candidateInputSchema>) {
    return this.notices.change(by.userId, async (tx) => {
      if (!(await tx.jobOpening.findUnique({ where: { id: input.openingId } })))
        throw missing('opening');
      const before = id ? await tx.candidate.findUnique({ where: { id } }) : null;
      if (id && (!before || before.erasedAt)) throw missing('candidate');
      const after = id
        ? await tx.candidate.update({ where: { id }, data: input })
        : await tx.candidate.create({ data: input });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: id ? 'candidate.changed' : 'candidate.added',
        targetType: 'candidate',
        targetId: after.id,
        before: before && { stage: before.stage },
        after: { stage: after.stage },
        reason: 'Recruitment',
      });
      return { id: after.id };
    });
  }

  /** Removes who it was; the count per stage stays right. */
  eraseCandidate(by: Person, id: string, reason: string) {
    return this.notices.change(by.userId, async (tx) => {
      const { count } = await tx.candidate.updateMany({
        where: { id, erasedAt: null },
        data: { name: 'Removed', email: null, phone: null, notes: null, erasedAt: new Date() },
      });
      if (count === 0) throw missing('candidate');
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'candidate.erased',
        targetType: 'candidate',
        targetId: id,
        before: null,
        after: { erased: true },
        reason,
      });
      return { id };
    });
  }

  // ───────────────────────────── Checklists ─────────────────────────────

  /**
   * Offboarding ends someone's sign-in, so this permission alone is not enough: they resigned
   * and it was accepted, or whoever does it may change employment status anyway. The accepted
   * last day counts, not one chosen here.
   */
  private async mayEnd(tx: Tx, by: Person, employeeId: string, lastDay: string): Promise<void> {
    if (holds(by, 'people.records.manage')) return;
    const accepted = await tx.resignation.findFirst({
      where: { employeeId, status: 'accepted', employee: { status: 'notice_period' } },
    });
    if (!accepted)
      throw forbidden('They have no accepted resignation. Ask someone who may change employees.');
    const agreed = isoDay(accepted.lastDay ?? accepted.askedLastDay);
    if (lastDay < agreed) throw conflict('too_early', `Their accepted last day is ${agreed}.`);
  }

  private async startTx(tx: Tx, by: Person, input: z.output<typeof checklistInputSchema>) {
    await lockOrg(tx);
    const e = await tx.employee.findUnique({ where: { id: input.employeeId } });
    if (!e || hasLeft(e.status)) throw missing('employee');
    if (input.kind === 'offboarding') {
      if (e.id === by.employeeId) throw forbidden('Someone else has to do your own offboarding.');
      if (!input.lastDay) throw conflict('no_last_day', 'Choose their last day.');
      await this.mayEnd(tx, by, e.id, input.lastDay);
    }
    const s = await tx.peopleSettings.findUniqueOrThrow({ where: { id: 1 } });
    const titles = s[input.kind];
    if (titles.length === 0) throw conflict('no_steps', 'Add the steps in HR settings first.');
    const c = await tx.checklist.create({
      data: {
        employeeId: e.id,
        kind: input.kind,
        lastDay: input.lastDay ? dayDate(input.lastDay) : null,
        createdById: by.userId,
        steps: { create: titles.map((title, position) => ({ title, position })) },
      },
    });
    await this.staff.audit(tx, {
      adminId: by.userId,
      action: `${input.kind}.started`,
      targetType: 'employee',
      targetId: e.id,
      before: null,
      after: { checklistId: c.id, lastDay: input.lastDay },
      reason: input.kind === 'onboarding' ? 'Started onboarding' : 'Started offboarding',
    });
    return { id: c.id };
  }

  start(by: Person, input: z.output<typeof checklistInputSchema>) {
    return unique(
      this.notices.change(by.userId, (tx) => this.startTx(tx, by, input)),
      'This list is already open for them.',
    );
  }

  async step(by: Person, id: string, stepId: string, done: boolean) {
    const { count } = await this.prisma.checklistStep.updateMany({
      where: {
        id: stepId,
        checklistId: id,
        checklist: { finishedAt: null },
        doneAt: done ? null : { not: null },
      },
      data: done ? { doneAt: new Date(), doneById: by.userId } : { doneAt: null, doneById: null },
    });
    if (count === 0)
      throw conflict('no_change', 'This step was already changed. Open the page again.');
    return { id: stepId, done };
  }

  /** Finishing offboarding also ends their sign-in and permissions; the record stays. */
  finish(by: Person, id: string, reason: string) {
    return this.notices.change(by.userId, async (tx) => {
      // Nobody changes a status between the check below and the end of their sign-in.
      await lockOrg(tx);
      const c = await tx.checklist.findUnique({
        where: { id },
        include: { steps: true, employee: true },
      });
      if (!c || c.finishedAt) throw missing('open list');
      if (c.steps.some((s) => !s.doneAt)) throw conflict('open_steps', 'Finish every step first.');
      if (c.kind === 'offboarding') {
        await this.mayEnd(tx, by, c.employeeId, todayIst());
        if (c.lastDay && isoDay(c.lastDay) > todayIst())
          throw conflict(
            'still_here',
            `Their last day is ${isoDay(c.lastDay)}. Finish it after that.`,
          );
        if (!hasLeft(c.employee.status))
          await this.people.setStatusTx(tx, by, c.employeeId, 'resigned', reason);
      }
      await tx.checklist.update({ where: { id }, data: { finishedAt: new Date() } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: `${c.kind}.finished`,
        targetType: 'employee',
        targetId: c.employeeId,
        before: null,
        after: { checklistId: id },
        reason,
      });
      return { id };
    });
  }

  // ───────────────────────────── Resignations ─────────────────────────────

  async resignations(by: Person): Promise<ResignationView[]> {
    const hr = holds(by, 'people.hiring.manage');
    if (!hr && !by.employeeId) return [];
    const rows = await this.prisma.resignation.findMany({
      where: hr ? {} : { employeeId: by.employeeId! },
      include: { employee: named },
      orderBy: { id: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      employee: r.employee,
      reason: r.reason,
      askedLastDay: isoDay(r.askedLastDay),
      lastDay: isoDayOr(r.lastDay),
      status: r.status,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
      mine: r.employeeId === by.employeeId,
    }));
  }

  resign(by: Person, input: { reason: string; lastDay: string }) {
    const employeeId = selfId(by);
    if (input.lastDay < todayIst()) throw conflict('past', 'The last day is in the past.');
    return unique(
      this.notices.change(by.userId, async (tx, tell) => {
        const accepted = await tx.resignation.findFirst({
          where: { employeeId, status: 'accepted', employee: { status: 'notice_period' } },
        });
        if (accepted) throw conflict('already', 'Your resignation was already accepted.');
        const r = await tx.resignation.create({
          data: { employeeId, reason: input.reason, askedLastDay: dayDate(input.lastDay) },
          include: { employee: true },
        });
        tell(
          await this.notices.deciders(tx, 'people.hiring.manage', {
            ...r.employee,
            departmentId: null,
            managerId: null,
          }),
          {
            kind: 'hr',
            title: `${r.employee.name} handed in a resignation`,
            href: '/people/offboarding',
          },
        );
        return { id: r.id };
      }),
      'You already handed one in. Wait for the answer, or withdraw it.',
    );
  }

  async withdraw(by: Person, id: string) {
    const { count } = await this.prisma.resignation.updateMany({
      where: { id, employeeId: selfId(by), status: 'submitted' },
      data: { status: 'withdrawn' },
    });
    if (count === 0) throw missing('open resignation');
    return { id };
  }

  /** Accepting starts the notice period and the offboarding list. */
  decide(by: Person, id: string, input: z.output<typeof resignationDecideSchema>) {
    if (!input.accept && !input.note)
      throw conflict('note_needed', 'Say why, so they know what to do.');
    if (input.accept && input.lastDay < todayIst())
      throw conflict('past', 'The last day is in the past.');
    return this.notices.change(by.userId, async (tx, tell) => {
      await lockOrg(tx);
      const r = await tx.resignation.findUnique({ where: { id }, include: { employee: true } });
      if (!r) throw missing('resignation');
      if (hasLeft(r.employee.status)) throw conflict('has_left', 'They no longer work here.');
      if (r.employeeId === by.employeeId)
        throw forbidden("You can't decide on your own resignation.");
      // Ending it sooner than they asked is a decision about their employment, not a yes to it.
      const asked = isoDay(r.askedLastDay);
      if (input.accept && input.lastDay < asked && !holds(by, 'people.records.manage'))
        throw forbidden(`They asked to stay until ${asked}. You can't choose an earlier day.`);
      const { count } = await tx.resignation.updateMany({
        where: { id, status: 'submitted' },
        data: {
          status: input.accept ? 'accepted' : 'declined',
          lastDay: input.accept ? dayDate(input.lastDay) : null,
          note: input.note,
          decidedById: by.userId,
          decidedAt: new Date(),
        },
      });
      if (count === 0) throw conflict('decided', 'This one is no longer waiting.');
      if (input.accept) {
        if (r.employee.status !== 'notice_period')
          await this.people.setStatusTx(
            tx,
            by,
            r.employeeId,
            'notice_period',
            'Resignation accepted',
          );
        const open = await tx.checklist.findFirst({
          where: { employeeId: r.employeeId, kind: 'offboarding', finishedAt: null },
        });
        if (open)
          await tx.checklist.update({
            where: { id: open.id },
            data: { lastDay: dayDate(input.lastDay) },
          });
        else
          await this.startTx(tx, by, {
            employeeId: r.employeeId,
            kind: 'offboarding',
            lastDay: input.lastDay,
          });
      }
      tell(r.employee.userId, {
        kind: 'hr',
        title: input.accept ? 'Your resignation was accepted' : 'Your resignation was not accepted',
        body: input.note ?? (input.accept ? `Last day ${input.lastDay}` : null),
        href: '/people/offboarding',
      });
      return { id };
    });
  }
}
