import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type announcementInputSchema,
  type AnnouncementView,
  type CaseDetail,
  type caseInputSchema,
  type CaseRow,
  hasLeft,
  holds,
  SURVEY_MIN,
  type surveyInputSchema,
  type SurveyQuestion,
  type SurveyResults,
  todayIst,
  type WelfareView,
} from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { forbidden, StaffService } from '../admin/staff.service.js';
import { FilesService } from './files.service.js';
import { NoticesService } from './notices.service.js';
import { PointsService } from './points.service.js';
import { type Scope, ScopeService } from './scope.service.js';
import {
  conflict,
  CURRENT,
  dayDate,
  isoDay,
  istStart,
  missing,
  named,
  selfId,
  type Tx,
} from './shared.js';

const THANKS_A_DAY = 5;
const reached = (departmentId: string | null): Prisma.EmployeeWhereInput => ({
  ...CURRENT,
  ...(departmentId
    ? { OR: [{ departmentId }, { extraDepartments: { some: { departmentId } } }] }
    : {}),
});

/** What people tell each other: announcements, HR requests, thanks and surveys. */
@Injectable()
export class CommsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly notices: NoticesService,
    private readonly points: PointsService,
    private readonly files: FilesService,
    private readonly rows: AdminRowsService,
    private readonly staff: StaffService,
  ) {}

  // ───────────────────────────── Announcements ─────────────────────────────

  private publishes(s: Scope, departmentId: string | null) {
    return s.all || (!!departmentId && s.departments.includes(departmentId));
  }

  private async myDepartments(by: Person): Promise<string[]> {
    if (!by.employeeId) return [];
    const e = await this.prisma.employee.findUniqueOrThrow({
      where: { id: by.employeeId },
      include: { extraDepartments: true },
    });
    return [
      ...(e.departmentId ? [e.departmentId] : []),
      ...e.extraDepartments.map((d) => d.departmentId),
    ];
  }

  async announcements(by: Person): Promise<AnnouncementView[]> {
    const [scope, mine] = await Promise.all([
      this.scopes.of(by, 'people.announce'),
      this.myDepartments(by),
    ]);
    const rows = await this.prisma.announcement.findMany({
      where: {
        archivedAt: null,
        ...(scope.all
          ? {}
          : {
              OR: [
                { departmentId: null },
                { departmentId: { in: [...mine, ...scope.departments] } },
              ],
            }),
      },
      include: { department: named, reads: true },
      orderBy: { id: 'desc' },
      take: 60,
    });
    const names = await this.rows.staffNames(rows.map((r) => r.byId));
    return Promise.all(
      rows.map(async (r) => {
        const own = r.reads.find((x) => x.employeeId === by.employeeId);
        const publishes = this.publishes(scope, r.departmentId);
        return {
          id: r.id,
          title: r.title,
          body: r.body,
          department: r.department,
          needsAck: r.needsAck,
          byName: names.get(r.byId) ?? null,
          at: r.createdAt.toISOString(),
          readAt: own?.readAt.toISOString() ?? null,
          acknowledgedAt: own?.ackAt?.toISOString() ?? null,
          reach: publishes
            ? {
                people: await this.prisma.employee.count({ where: reached(r.departmentId) }),
                read: r.reads.length,
                acknowledged: r.reads.filter((x) => x.ackAt).length,
              }
            : null,
          mayArchive: publishes,
        };
      }),
    );
  }

  async publish(by: Person, input: z.output<typeof announcementInputSchema>) {
    const scope = await this.scopes.of(by, 'people.announce');
    if (!this.publishes(scope, input.departmentId))
      throw forbidden('You can publish to your own department only.');
    return this.notices.change(
      by.userId,
      async (tx, tell) => {
        if (input.departmentId) {
          const d = await tx.department.findUnique({ where: { id: input.departmentId } });
          if (!d?.active) throw missing('department');
        }
        const a = await tx.announcement.create({ data: { ...input, byId: by.userId } });
        const people = await tx.employee.findMany({
          where: reached(input.departmentId),
          select: { userId: true },
        });
        tell(
          people.map((p) => p.userId),
          {
            kind: 'announcement',
            title: a.title,
            body: a.needsAck ? 'Please read it and confirm.' : null,
            href: '/people/announcements',
          },
        );
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'announcement.published',
          targetType: 'announcement',
          targetId: a.id,
          before: null,
          after: { title: a.title, departmentId: a.departmentId, needsAck: a.needsAck },
          reason: 'Published an announcement',
        });
        return { id: a.id };
      },
      true,
    );
  }

  async seen(by: Person, id: string, acknowledge: boolean) {
    const employeeId = selfId(by);
    const a = await this.prisma.announcement.findUnique({ where: { id } });
    if (!a || a.archivedAt) throw missing('announcement');
    if (a.departmentId && !(await this.myDepartments(by)).includes(a.departmentId))
      throw missing('announcement');
    const ackAt = acknowledge && a.needsAck ? new Date() : null;
    const key = { announcementId_employeeId: { announcementId: id, employeeId } };
    const before = await this.prisma.announcementRead.findUnique({ where: key });
    await this.prisma.announcementRead.upsert({
      where: key,
      create: { announcementId: id, employeeId, ackAt },
      // The first time stays.
      update: ackAt && !before?.ackAt ? { ackAt } : {},
    });
    return { id };
  }

  async archive(by: Person, id: string, reason: string) {
    const scope = await this.scopes.of(by, 'people.announce');
    return this.notices.change(
      by.userId,
      async (tx) => {
        const a = await tx.announcement.findUnique({ where: { id } });
        if (!a || a.archivedAt || !this.publishes(scope, a.departmentId))
          throw missing('announcement');
        await tx.announcement.update({ where: { id }, data: { archivedAt: new Date() } });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'announcement.archived',
          targetType: 'announcement',
          targetId: id,
          before: { title: a.title },
          after: { archived: true },
          reason,
        });
        return { id };
      },
      true,
    );
  }

  // ───────────────────────────── Feedback and HR requests ─────────────────────────────

  /** Only the person and those who answer; heads and managers see nothing here. */
  async cases(by: Person): Promise<CaseRow[]> {
    const hr = holds(by, 'people.cases.manage');
    if (!hr && !by.employeeId) return [];
    const rows = await this.prisma.hrCase.findMany({
      where: hr ? {} : { employeeId: by.employeeId },
      include: { employee: named },
      orderBy: { updatedAt: 'desc' },
      take: 200,
    });
    return rows.map((r) => this.caseRow(by, r));
  }

  private caseRow(
    by: Person,
    r: Prisma.HrCaseGetPayload<{ include: { employee: typeof named } }>,
  ): CaseRow {
    return {
      id: r.id,
      code: r.code,
      kind: r.kind,
      subject: r.subject,
      status: r.status,
      from: r.employee,
      mine: !!r.employeeId && r.employeeId === by.employeeId,
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  private async openCase(tx: Tx, by: Person, id: string) {
    const c = await tx.hrCase.findUnique({ where: { id }, include: { employee: true } });
    const mine = !!c?.employeeId && c.employeeId === by.employeeId;
    if (!c || (!mine && !holds(by, 'people.cases.manage'))) throw missing('request');
    return { c, mine };
  }

  async case(by: Person, id: string): Promise<CaseDetail> {
    const { c, mine } = await this.openCase(this.prisma, by, id);
    const messages = await this.prisma.hrCaseMessage.findMany({
      where: { caseId: id },
      orderBy: { id: 'asc' },
      take: 500,
    });
    if (!mine)
      await this.staff.audit(this.prisma, {
        adminId: by.userId,
        action: 'hr_case.view',
        targetType: 'hr_case',
        targetId: id,
        before: null,
        after: null,
        reason: 'Opened a confidential request',
      });
    const names = await this.rows.staffNames(messages.map((m) => m.byId));
    return {
      ...this.caseRow(by, {
        ...c,
        employee: c.employee && { id: c.employee.id, name: c.employee.name },
      }),
      messages: messages.map((m) => ({
        id: m.id,
        fromHr: m.fromHr,
        name: m.byId ? (names.get(m.byId) ?? null) : null,
        text: m.text,
        at: m.createdAt.toISOString(),
      })),
      maySetStatus: !mine,
    };
  }

  /** Without a name, nothing that leads to the sender is stored: no id, no audit row, no key. */
  async send(by: Person, input: z.output<typeof caseInputSchema>): Promise<{ id: string | null }> {
    const employeeId = input.anonymous ? null : selfId(by);
    return this.notices.change(input.anonymous ? null : by.userId, async (tx, tell) => {
      const [seq] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('hr_case_code_seq') AS n`;
      const c = await tx.hrCase.create({
        data: {
          code: `VAR-HR-${String(seq!.n).padStart(4, '0')}`,
          kind: input.kind,
          subject: input.subject,
          employeeId,
          messages: {
            create: { fromHr: false, byId: input.anonymous ? null : by.userId, text: input.text },
          },
        },
        include: { employee: true },
      });
      tell(
        await this.notices.deciders(
          tx,
          'people.cases.manage',
          // Not their manager: this is confidential.
          c.employee && { ...c.employee, managerId: null, departmentId: null },
        ),
        {
          kind: 'hr',
          title: input.kind === 'feedback' ? 'New feedback' : 'New HR request',
          body: c.code,
          href: `/people/feedback?open=${c.id}`,
        },
      );
      return { id: input.anonymous ? null : c.id };
    });
  }

  reply(by: Person, id: string, text: string) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const { c, mine } = await this.openCase(tx, by, id);
      if (!c.employeeId)
        throw conflict('no_name', 'This was sent without a name, so nobody would get the answer.');
      if (c.status === 'closed') throw conflict('closed', 'This request is closed.');
      const m = await tx.hrCaseMessage.create({
        data: { caseId: id, fromHr: !mine, byId: by.userId, text },
      });
      await tx.hrCase.update({
        where: { id },
        data: {
          updatedAt: new Date(),
          ...(!mine && c.status === 'open' ? { status: 'in_progress' } : {}),
        },
      });
      const notice = {
        kind: 'hr' as const,
        title: `New answer in ${c.code}`,
        href: `/people/feedback?open=${id}`,
      };
      if (mine)
        tell(
          await this.notices.deciders(tx, 'people.cases.manage', {
            id: c.employeeId,
            departmentId: null,
            managerId: null,
          }),
          notice,
        );
      else tell(c.employee!.userId, notice);
      return { id: m.id };
    });
  }

  setCaseStatus(by: Person, id: string, status: CaseRow['status']) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const { c, mine } = await this.openCase(tx, by, id);
      if (mine) throw forbidden('Someone else has to handle your own request.');
      if (c.status === status) return { id, status };
      await tx.hrCase.update({ where: { id }, data: { status } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'hr_case.status',
        targetType: 'hr_case',
        targetId: id,
        before: { status: c.status },
        after: { status },
        reason: 'Changed the state of a request',
      });
      if (status === 'closed')
        tell(c.employee?.userId, {
          kind: 'hr',
          title: `${c.code} is closed`,
          href: `/people/feedback?open=${id}`,
        });
      return { id, status };
    });
  }

  // ───────────────────────────── Thanks, birthdays and surveys ─────────────────────────────

  async welfare(by: Person): Promise<WelfareView> {
    const today = todayIst();
    const [thanks, birthdays, me, surveys] = await Promise.all([
      this.prisma.recognition.findMany({
        where: { hiddenAt: null },
        include: { from: named, to: named },
        orderBy: { id: 'desc' },
        take: 30,
      }),
      this.prisma.employee.findMany({
        where: { ...CURRENT, showBirthday: true, birthday: { not: null } },
        select: { name: true, birthday: true },
      }),
      by.employeeId
        ? this.prisma.employee.findUniqueOrThrow({
            where: { id: by.employeeId },
            select: { birthday: true, showBirthday: true },
          })
        : null,
      this.prisma.survey.findMany({
        include: {
          done: { where: { employeeId: by.employeeId ?? '00000000-0000-0000-0000-000000000000' } },
          _count: { select: { answers: true } },
        },
        orderBy: { id: 'desc' },
        take: 20,
      }),
    ]);
    // The next 30 days, across the new year too.
    const soon = birthdays
      .map((b) => {
        const thisYear = `${today.slice(0, 4)}-${b.birthday!}`;
        const day =
          thisYear >= today ? thisYear : `${Number(today.slice(0, 4)) + 1}-${b.birthday!}`;
        return { name: b.name, day };
      })
      .filter((b) => Date.parse(b.day) - Date.parse(today) <= 30 * 86_400_000)
      .sort((a, b) => a.day.localeCompare(b.day));
    const runs = holds(by, 'people.policies.manage');
    return {
      thanks: thanks.map((t) => ({
        id: t.id,
        from: t.from.name,
        to: t.to,
        text: t.text,
        at: t.createdAt.toISOString(),
      })),
      birthdays: soon,
      mine: me && { birthday: me.birthday, show: me.showBirthday },
      surveys: surveys
        .map((s) => ({
          id: s.id,
          title: s.title,
          about: s.about,
          questions: s.questions as SurveyQuestion[],
          closesOn: isoDay(s.closesOn),
          open: !s.closedAt && isoDay(s.closesOn) >= today,
          answered: s.done.length > 0,
          answers: runs ? s._count.answers : null,
        }))
        .filter((s) => s.open || runs),
    };
  }

  thank(by: Person, toId: string, text: string) {
    const fromId = selfId(by);
    if (toId === fromId) throw conflict('self', 'Choose a colleague.');
    return this.notices.change(
      by.userId,
      async (tx, tell) => {
        const [to, today, from] = await Promise.all([
          tx.employee.findUnique({ where: { id: toId } }),
          tx.recognition.count({ where: { fromId, createdAt: { gte: istStart(todayIst()) } } }),
          tx.employee.findUniqueOrThrow({ where: { id: fromId } }),
        ]);
        if (!to || hasLeft(to.status)) throw missing('employee');
        if (today >= THANKS_A_DAY)
          throw new AppError(
            'enough_today',
            `You can thank ${THANKS_A_DAY} times a day. Go on tomorrow.`,
            HttpStatus.TOO_MANY_REQUESTS,
          );
        const r = await tx.recognition.create({ data: { fromId, toId, text } });
        tell(to.userId, {
          kind: 'thanks',
          title: `${from.name} thanked you`,
          body: text,
          href: '/people/welfare',
        });
        await this.points.earnTx(tx, toId, tell);
        return { id: r.id };
      },
      true,
    );
  }

  hideThanks(by: Person, id: string, reason: string) {
    return this.notices.change(
      by.userId,
      async (tx) => {
        const r = await tx.recognition.findUnique({ where: { id } });
        if (!r || r.hiddenAt) throw missing('message');
        await tx.recognition.update({ where: { id }, data: { hiddenAt: new Date() } });
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'recognition.hidden',
          targetType: 'recognition',
          targetId: id,
          before: { text: r.text },
          after: { hidden: true },
          reason,
        });
        return { id };
      },
      true,
    );
  }

  async setBirthday(by: Person, birthday: string | null, show: boolean) {
    await this.prisma.employee.update({
      where: { id: selfId(by) },
      data: { birthday, showBirthday: show && birthday !== null },
    });
    return { saved: true };
  }

  async setPhoto(by: Person, fileId: string | null) {
    const id = selfId(by);
    return this.prisma.$transaction(async (tx) => {
      if (fileId) await this.files.takeTx(tx, by.userId, [fileId], true);
      await tx.employee.update({ where: { id }, data: { photoFileId: fileId } });
      return { saved: true };
    });
  }

  addSurvey(by: Person, input: z.output<typeof surveyInputSchema>) {
    if (input.closesOn < todayIst()) throw conflict('past', 'Choose a day that is still to come.');
    return this.notices.change(
      by.userId,
      async (tx, tell) => {
        const s = await tx.survey.create({
          data: { ...input, closesOn: dayDate(input.closesOn), byId: by.userId },
        });
        const people = await tx.employee.findMany({ where: CURRENT, select: { userId: true } });
        tell(
          people.map((p) => p.userId),
          {
            kind: 'announcement',
            title: `Survey: ${s.title}`,
            body: 'Your answers are kept without your name.',
            href: '/people/welfare',
          },
        );
        await this.staff.audit(tx, {
          adminId: by.userId,
          action: 'survey.created',
          targetType: 'survey',
          targetId: s.id,
          before: null,
          after: { title: s.title, questions: input.questions.length },
          reason: 'Started a survey',
        });
        return { id: s.id };
      },
      true,
    );
  }

  /** Two rows that don't know each other: that someone answered, and what was answered. */
  async answer(by: Person, id: string, answers: (number | string)[]): Promise<{ saved: true }> {
    const employeeId = selfId(by);
    const s = await this.prisma.survey.findUnique({ where: { id } });
    if (!s) throw missing('survey');
    if (s.closedAt || isoDay(s.closesOn) < todayIst())
      throw conflict('closed', 'This survey is closed.');
    const questions = s.questions as SurveyQuestion[];
    const fits =
      answers.length === questions.length &&
      questions.every((q, i) => typeof answers[i] === (q.kind === 'rating' ? 'number' : 'string'));
    if (!fits) throw new AppError('bad_answers', 'Answer every question.', HttpStatus.BAD_REQUEST);
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.surveyDone.createMany({
        data: { surveyId: id, employeeId },
        skipDuplicates: true,
      });
      if (count === 0) throw conflict('already', 'You already answered this survey.');
      await tx.surveyAnswer.create({ data: { surveyId: id, answers } });
    });
    return { saved: true };
  }

  async results(id: string): Promise<SurveyResults> {
    const s = await this.prisma.survey.findUnique({ where: { id }, include: { answers: true } });
    if (!s) throw missing('survey');
    // While it is open, comparing the result before and after one answer would show that answer.
    const closed = s.closedAt !== null || isoDay(s.closesOn) < todayIst();
    const enough = closed && s.answers.length >= SURVEY_MIN;
    const all = enough ? s.answers.map((a) => a.answers as (number | string)[]) : [];
    return {
      title: s.title,
      answers: s.answers.length,
      closed,
      enough,
      questions: (s.questions as SurveyQuestion[]).map((q, i) => {
        const given = all.map((a) => a[i]);
        const numbers = given.filter((v): v is number => typeof v === 'number');
        const rating = q.kind === 'rating' && enough;
        return {
          text: q.text,
          average: rating ? numbers.reduce((a, b) => a + b, 0) / numbers.length : null,
          counts: rating ? [1, 2, 3, 4, 5].map((n) => numbers.filter((v) => v === n).length) : null,
          // In the order of the alphabet, not the order they came in.
          texts:
            q.kind === 'text'
              ? given.filter((v): v is string => typeof v === 'string' && v !== '').sort()
              : [],
        };
      }),
    };
  }

  async closeSurvey(by: Person, id: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.survey.updateMany({
        where: { id, closedAt: null },
        data: { closedAt: new Date() },
      });
      if (count === 0) throw missing('open survey');
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'survey.closed',
        targetType: 'survey',
        targetId: id,
        before: null,
        after: { closed: true },
        reason,
      });
      return { id };
    });
  }
}
