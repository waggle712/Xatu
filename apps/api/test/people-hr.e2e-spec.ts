import type { INestApplication } from '@nestjs/common';
import { addDays, todayIst } from '@xatu/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearRateLimits, createTestApp } from './support/app.js';
import { company } from './support/people.js';

type Company = ReturnType<typeof company>;
type Someone = Awaited<ReturnType<Company['employee']>>;

/** Leave, attendance, HR requests, joining and leaving, reviews and reports. */
describe('Time and HR (e2e)', () => {
  let app: INestApplication;
  let c: Company;
  let owner: { userId: string; token: string };
  let hr: Someone;
  let head: Someone;
  let worker: Someone;
  let colleague: Someone;
  let otherHead: Someone;
  let ops: string;
  let marketing: string;
  const today = todayIst();
  /** The next Monday at least a week away: a plain working day. */
  const monday = (() => {
    let d = addDays(today, 7);
    while (new Date(d).getUTCDay() !== 1) d = addDays(d, 1);
    return d.slice(0, 4) === addDays(d, 12).slice(0, 4) ? d : `${Number(d.slice(0, 4)) + 1}-02-01`;
  })();

  beforeAll(async () => {
    ({ app } = await createTestApp());
    c = company(app);
    owner = await c.staff();
    ops = await c.department('Operations');
    marketing = await c.department('Marketing');
    hr = await c.employee({
      name: 'Hr Person',
      departmentId: await c.department('Human Resources'),
      grants: (
        [
          'people.records.view',
          'people.records.manage',
          'people.time.manage',
          'people.announce',
          'people.cases.manage',
          'people.hiring.manage',
          'people.reviews.manage',
          'people.reports.view',
          'people.policies.manage',
        ] as const
      ).map((permission) => ({ permission, departmentId: null })),
    });
    head = await c.employee({ name: 'Head Of Ops', departmentId: ops });
    worker = await c.employee({ name: 'Worker One', departmentId: ops });
    colleague = await c.employee({ name: 'Worker Two', departmentId: ops });
    otherHead = await c.employee({ name: 'Head Of Marketing', departmentId: marketing });
    await c.prisma.department.update({ where: { id: ops }, data: { headId: head.id } });
    await c.prisma.department.update({ where: { id: marketing }, data: { headId: otherHead.id } });
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const leaveType = async (name: string) =>
    (await c.prisma.leaveType.findUniqueOrThrow({ where: { name } })).id;
  const leave = async (over: object = {}) => ({
    typeId: await leaveType('Sick'),
    from: monday,
    to: monday,
    halfDay: false,
    reason: 'Fever since last night',
    fileId: null,
    ...over,
  });

  describe('leave', () => {
    it('is asked, decided by the head, and kept private', async () => {
      const asked = await c
        .post('leave', worker.token, await leave({ to: addDays(monday, 7) }))
        .expect(201);
      // Monday to Monday with a Sunday off.
      expect(asked.body.days).toBe(7);
      const id = asked.body.id as string;

      await c.post(`leave/${id}/decide`, worker.token, { approve: true, note: null }).expect(403);
      await c
        .post(`leave/${id}/decide`, colleague.token, { approve: true, note: null })
        .expect(403);
      await c
        .post(`leave/${id}/decide`, otherHead.token, { approve: true, note: null })
        .expect(404);
      const others = (await c.get('leave/team', otherHead.token).expect(200)).body;
      expect(JSON.stringify(others)).not.toContain('Fever');

      const team = (await c.get('leave/team', head.token).expect(200)).body;
      expect(team[0]).toMatchObject({ id, reason: 'Fever since last night', mayDecide: true });
      // The notice says that, not why.
      const notices = JSON.stringify((await c.get('notices', head.token)).body);
      expect(notices).toContain('Worker One asks for leave');
      expect(notices).not.toContain('Fever');

      await c.post(`leave/${id}/decide`, head.token, { approve: false, note: null }).expect(409);
      await c.post(`leave/${id}/decide`, head.token, { approve: true, note: null }).expect(201);
      await c.post(`leave/${id}/decide`, head.token, { approve: true, note: null }).expect(409);
      const mine = (await c.get('leave', worker.token).expect(200)).body;
      expect(mine.requests[0]).toMatchObject({ status: 'approved', decidedByName: 'Head Of Ops' });
      // Approved leave that hasn't started can still be cancelled by the person.
      await c.post(`leave/${id}/cancel`, colleague.token).expect(404);
      await c.post(`leave/${id}/cancel`, worker.token).expect(201);
    });

    it('nobody decides their own, not even a head or HR', async () => {
      for (const who of [head, hr]) {
        const { id } = (await c.post('leave', who.token, await leave()).expect(201)).body;
        await c.post(`leave/${id}/decide`, who.token, { approve: true, note: null }).expect(403);
      }
    });

    it('counts half days, holidays and the yearly limit, and refuses an overlap', async () => {
      const who = await c.employee({ departmentId: ops });
      const type = (
        await c
          .post('leave-types', hr.token, {
            name: 'Test Leave',
            yearlyDays: 2,
            paid: true,
            active: true,
          })
          .expect(201)
      ).body.id as string;
      const ask = (over: object) =>
        leave({ typeId: type, ...over }).then((b) => c.post('leave', who.token, b));
      const half = await ask({ halfDay: true });
      expect(half.body.days).toBe(0.5);
      expect((await ask({})).body.error.code).toBe('overlap');
      const holiday = addDays(monday, 1);
      await c.post('holidays', hr.token, { day: holiday, name: 'Test Day' }).expect(201);
      expect((await ask({ from: holiday, to: holiday })).body.error.code).toBe('no_workday');
      // Two days are left over a holiday: Tuesday doesn't count.
      const two = await ask({ from: holiday, to: addDays(monday, 3) });
      expect(two.status).toBe(409);
      expect(two.body.error.message).toContain('1.5 days');
      expect((await ask({ from: holiday, to: addDays(monday, 2) })).body.days).toBe(1);
      const mine = (await c.get('leave', who.token)).body;
      if (monday.slice(0, 4) === today.slice(0, 4))
        expect(
          mine.balances.find((b: { type: { id: string } }) => b.type.id === type),
        ).toMatchObject({ waiting: 1.5, left: 0.5 });
      const h = (await c.get('settings', hr.token)).body.holidays[0].id as string;
      await c.post(`holidays/${h}/remove`, hr.token).expect(201);
    });

    it('two requests for the same day at the same moment: one wins', async () => {
      const who = await c.employee({ departmentId: ops });
      const body = await leave();
      const both = await Promise.all([1, 2, 3].map(() => c.post('leave', who.token, body)));
      expect(both.map((b) => b.status).sort()).toEqual([201, 409, 409]);
    });

    it('opens the document of a request only for the person and the decider', async () => {
      const data = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 1)]).toString(
        'base64',
      );
      const file = (
        await c
          .post('files', worker.token, { name: 'note.pdf', type: 'application/pdf', data })
          .expect(201)
      ).body.id as string;
      await c
        .post(
          'leave',
          worker.token,
          await leave({ from: addDays(monday, 9), to: addDays(monday, 9), fileId: file }),
        )
        .expect(201);
      await c.get(`files/${file}`, worker.token).expect(200);
      await c.get(`files/${file}`, head.token).expect(200);
      await c.get(`files/${file}`, colleague.token).expect(404);
      await c.get(`files/${file}`, otherHead.token).expect(404);
    });
  });

  describe('attendance', () => {
    it('checks in and out once a day', async () => {
      const who = await c.employee({ departmentId: ops });
      const check = (action: string) =>
        c.post('attendance/check', who.token, { action, mode: 'remote' });
      await check('out').expect(409);
      await check('in').expect(201);
      await check('in').expect(409);
      const team = (await c.get('attendance/today', head.token).expect(200)).body.rows;
      expect(
        team.find((r: { employee: { id: string } }) => r.employee.id === who.id),
      ).toMatchObject({ state: 'in', mode: 'remote' });
      await check('out').expect(201);
      const month = (await c.get('attendance', who.token).expect(200)).body;
      expect(month.totals).toMatchObject({ worked: 1, missing: 0 });
      expect(month.today.out).toBeTruthy();
      // Only for those who manage them.
      await c.get(`attendance?employeeId=${who.id}`, colleague.token).expect(403);
      await c.get(`attendance?employeeId=${who.id}`, otherHead.token).expect(403);
      await c.get(`attendance?employeeId=${who.id}`, head.token).expect(200);
      await c.get('attendance/today', worker.token).expect(403);
    });

    it('changes a day only after someone else approved the correction', async () => {
      const day = addDays(today, -3);
      const body = { day, in: '09:30', out: '18:00', mode: 'office', note: 'I forgot to check in' };
      const { id } = (await c.post('attendance/fixes', worker.token, body).expect(201)).body;
      await c.post('attendance/fixes', worker.token, body).expect(409);
      await c
        .post('attendance/fixes', worker.token, { ...body, day: addDays(today, -80) })
        .expect(409);
      await c
        .post(`attendance/fixes/${id}`, worker.token, { approve: true, note: null })
        .expect(403);
      await c
        .post(`attendance/fixes/${id}`, otherHead.token, { approve: true, note: null })
        .expect(404);
      const row = () =>
        c.prisma.attendanceDay.findFirst({
          where: { employeeId: worker.id, day: new Date(day) },
        });
      expect(await row()).toBeNull();
      await c.post(`attendance/fixes/${id}`, head.token, { approve: true, note: null }).expect(201);
      const after = (await row())!;
      expect(after.corrected).toBe(true);
      expect(after.outAt!.getTime() - after.inAt.getTime()).toBe(8.5 * 3_600_000);
    });
  });

  describe('announcements, feedback and welfare', () => {
    it('reaches the company or one department, and counts who confirmed', async () => {
      const body = { title: 'Diwali hours', body: 'We close at two.', needsAck: true };
      await c.post('announcements', worker.token, { ...body, departmentId: null }).expect(403);
      await c.post('announcements', head.token, { ...body, departmentId: null }).expect(403);
      await c.post('announcements', head.token, { ...body, departmentId: marketing }).expect(403);
      const { id } = (
        await c.post('announcements', head.token, { ...body, departmentId: ops }).expect(201)
      ).body;
      const list = async (who: { token: string }) =>
        (await c.get('announcements', who.token).expect(200)).body as {
          id: string;
          reach: { read: number; acknowledged: number } | null;
          acknowledgedAt: string | null;
        }[];
      expect((await list(otherHead)).map((a) => a.id)).not.toContain(id);
      await c.post(`announcements/${id}/seen`, otherHead.token, { acknowledge: true }).expect(404);
      await c.post(`announcements/${id}/seen`, worker.token, { acknowledge: true }).expect(201);
      const mine = (await list(worker)).find((a) => a.id === id)!;
      expect(mine.acknowledgedAt).toBeTruthy();
      expect(mine.reach).toBeNull();
      expect((await list(head)).find((a) => a.id === id)!.reach).toMatchObject({
        read: 1,
        acknowledged: 1,
      });
      await c.post(`announcements/${id}/archive`, otherHead.token).expect(404);
      await c.post(`announcements/${id}/archive`, head.token).expect(201);
      expect((await list(worker)).map((a) => a.id)).not.toContain(id);
    });

    it('keeps an HR request between the person and HR', async () => {
      const { id } = (
        await c
          .post('cases', worker.token, {
            kind: 'hr_request',
            subject: 'A private matter',
            text: 'Please talk to me about it',
            anonymous: false,
          })
          .expect(201)
      ).body;
      for (const who of [colleague, head, otherHead]) {
        await c.get(`cases/${id}`, who.token).expect(404);
        expect((await c.get('cases', who.token)).body).toEqual([]);
        await c.post(`cases/${id}/reply`, who.token, { text: 'Hi' }).expect(404);
      }
      await c.post(`cases/${id}/reply`, hr.token, { text: 'Come by at four' }).expect(201);
      const mine = (await c.get(`cases/${id}`, worker.token).expect(200)).body;
      expect(mine).toMatchObject({ status: 'in_progress', maySetStatus: false });
      expect(mine.messages).toHaveLength(2);
      await c.post(`cases/${id}/status`, hr.token, { status: 'closed' }).expect(201);
      await c.post(`cases/${id}/reply`, worker.token, { text: 'Thanks' }).expect(409);
    });

    it('stores nothing that leads to the sender of feedback without a name', async () => {
      const text = 'The lunch room is too loud for calls';
      const before = await c.prisma.adminAuditLog.count();
      const sent = await c
        .post('cases', worker.token, {
          kind: 'feedback',
          subject: 'Lunch room',
          text,
          anonymous: true,
        })
        .expect(201);
      expect(sent.body).toEqual({ id: null });
      const row = await c.prisma.hrCase.findFirstOrThrow({
        where: { subject: 'Lunch room' },
        include: { messages: true },
      });
      expect(row.employeeId).toBeNull();
      expect(row.messages[0]!.byId).toBeNull();
      expect(await c.prisma.adminAuditLog.count()).toBe(before);
      // The usual record of a repeated press would name the sender and hold the text.
      expect(
        await c.prisma.idempotencyRecord.count({
          where: {
            userId: worker.userId,
            endpoint: { endsWith: '/admin/people/cases' },
            createdAt: { gte: row.createdAt },
          },
        }),
      ).toBe(0);
      const seen = (await c.get(`cases/${row.id}`, hr.token).expect(200)).body;
      expect(seen.from).toBeNull();
      expect(JSON.stringify(seen)).not.toContain(worker.name);
      await c.post(`cases/${row.id}/reply`, hr.token, { text: 'Hello' }).expect(409);
      // An HR request needs a name.
      await c
        .post('cases', worker.token, { kind: 'hr_request', subject: 'Abc', text, anonymous: true })
        .expect(400);
    });

    it('thanks a colleague, not yourself, at most five times a day', async () => {
      const thank = (toId: string) =>
        c.post('recognitions', colleague.token, { toId, text: 'Helped me with the boxes' });
      await thank(colleague.id).expect(409);
      for (let i = 0; i < 5; i++) await thank(worker.id).expect(201);
      await thank(worker.id).expect(429);
      const { body } = await c.get('welfare', worker.token).expect(200);
      expect(body.thanks[0]).toMatchObject({ from: 'Worker Two', to: { id: worker.id } });
      await c.post(`recognitions/${body.thanks[0].id}/hide`, worker.token).expect(403);
      await c.post(`recognitions/${body.thanks[0].id}/hide`, hr.token).expect(201);
    });

    it('shows a birthday only when the person wants it', async () => {
      const birthday = addDays(today, 3).slice(5);
      const names = async () =>
        (await c.get('welfare', colleague.token)).body.birthdays.map(
          (b: { name: string }) => b.name,
        );
      await c.post('me/birthday', worker.token, { birthday, show: false }).expect(201);
      expect(await names()).not.toContain('Worker One');
      await c.post('me/birthday', worker.token, { birthday, show: true }).expect(201);
      expect(await names()).toContain('Worker One');
      await c.post('me/birthday', worker.token, { birthday: '02-31', show: true }).expect(400);
    });

    it('shows survey results only from three answers on, without names', async () => {
      const { id } = (
        await c
          .post('surveys', hr.token, {
            title: 'How is work',
            about: null,
            questions: [
              { text: 'How was your week', kind: 'rating' },
              { text: 'What should change', kind: 'text' },
            ],
            closesOn: addDays(today, 5),
          })
          .expect(201)
      ).body;
      await c.get(`surveys/${id}/results`, worker.token).expect(403);
      const answer = (who: Someone, answers: unknown[]) =>
        c.post(`surveys/${id}/answer`, who.token, { answers });
      await answer(worker, ['good', 4]).expect(400);
      await answer(worker, [4, 'More light']).expect(201);
      await answer(worker, [1, 'Again']).expect(409);
      await answer(colleague, [5, '']).expect(201);
      let r = (await c.get(`surveys/${id}/results`, hr.token).expect(200)).body;
      expect(r).toMatchObject({ answers: 2, enough: false });
      expect(JSON.stringify(r)).not.toContain('More light');
      await answer(head, [3, 'Less noise']).expect(201);
      // Still open: comparing before and after one answer would give that person away.
      r = (await c.get(`surveys/${id}/results`, hr.token).expect(200)).body;
      expect(r).toMatchObject({ answers: 3, closed: false, enough: false });
      expect(JSON.stringify(r)).not.toContain('More light');
      await c.post(`surveys/${id}/close`, hr.token).expect(201);
      r = (await c.get(`surveys/${id}/results`, hr.token).expect(200)).body;
      expect(r.questions[0]).toMatchObject({ average: 4, counts: [0, 0, 1, 1, 1] });
      expect(r.questions[1].texts).toEqual(['Less noise', 'More light']);
      const row = await c.prisma.surveyAnswer.findFirstOrThrow({ where: { surveyId: id } });
      expect(Object.keys(row)).not.toContain('employeeId');
    });
  });

  describe('joining and leaving', () => {
    it('runs a resignation to the end: notice, list, no sign-in, record kept', async () => {
      const leaver = await c.employee({ name: 'Leaver', departmentId: ops });
      const { id } = (
        await c
          .post('resignations', leaver.token, { reason: 'Moving to Madurai', lastDay: today })
          .expect(201)
      ).body;
      await c
        .post('resignations', leaver.token, { reason: 'Moving to Madurai', lastDay: today })
        .expect(409);
      // Private: the head doesn't read it.
      expect((await c.get('resignations', head.token)).body).toEqual([]);
      const yes = { accept: true, lastDay: today, note: null };
      await c.post(`resignations/${id}/decide`, head.token, yes).expect(403);
      await c.post(`resignations/${id}/decide`, hr.token, yes).expect(201);
      const e = () => c.prisma.employee.findUniqueOrThrow({ where: { id: leaver.id } });
      expect((await e()).status).toBe('notice_period');

      const hiring = (await c.get('hiring', hr.token).expect(200)).body;
      const list = hiring.checklists.find(
        (l: { employee: { id: string } }) => l.employee.id === leaver.id,
      );
      expect(list).toMatchObject({ kind: 'offboarding', lastDay: today });
      await c.post(`checklists/${list.id}/finish`, hr.token).expect(409);
      for (const s of list.steps)
        await c.post(`checklists/${list.id}/steps/${s.id}`, hr.token, { done: true }).expect(201);
      await c.post(`checklists/${list.id}/finish`, hr.token).expect(201);
      expect(await e()).toMatchObject({ status: 'resigned', name: 'Leaver' });
      expect((await e()).leftOn).toBeTruthy();
      await c.get('home', leaver.token).expect(401);
      await c.get(`employees/${leaver.id}`, hr.token).expect(200);
    });

    it('ends nobody without an accepted resignation or the right to change employees', async () => {
      const hiring = await c.employee({
        grants: [{ permission: 'people.hiring.manage', departmentId: null }],
      });
      const start = (token: string, lastDay: string | null = today) =>
        c.post('checklists', token, { employeeId: colleague.id, kind: 'offboarding', lastDay });
      await start(hiring.token).expect(403);
      await start(hr.token, null).expect(409);
      const { id } = (await start(hr.token).expect(201)).body;
      await c.prisma.checklistStep.updateMany({
        where: { checklistId: id },
        data: { doneAt: new Date() },
      });
      await c.post(`checklists/${id}/finish`, hiring.token).expect(403);
      const e = await c.prisma.employee.findUniqueOrThrow({ where: { id: colleague.id } });
      expect(e.status).toBe('active');

      // Only the notice period of the resignation that was accepted, and not before its last day.
      const e2 = await c.employee({ departmentId: ops });
      const resign = async () =>
        (
          await c
            .post('resignations', e2.token, { reason: 'Moving to Madurai', lastDay: monday })
            .expect(201)
        ).body.id as string;
      const accept = (r: string) =>
        c
          .post(`resignations/${r}/decide`, hr.token, { accept: true, lastDay: monday, note: null })
          .expect(201);
      const status = (s: string) =>
        c.post(`employees/${e2.id}/status`, hr.token, { status: s }).expect(201);
      const begin = (lastDay: string) =>
        c.post('checklists', hiring.token, { employeeId: e2.id, kind: 'offboarding', lastDay });
      await accept(await resign());
      await c.prisma.checklist.updateMany({
        where: { employeeId: e2.id },
        data: { finishedAt: new Date() },
      });
      await begin(today).expect(409);
      // The holder of the joining and leaving permission can't pick an earlier end either.
      await status('active');
      const early = await resign();
      await c
        .post(`resignations/${early}/decide`, hiring.token, {
          accept: true,
          lastDay: today,
          note: null,
        })
        .expect(403);
      await c.post(`resignations/${early}/withdraw`, e2.token).expect(201);
      await status('notice_period');
      await begin(monday).expect(403);
      // They can resign again later.
      await status('active');
      const again = await resign();
      await accept(again);

      // Leaving closes a waiting one, so nobody can accept it afterwards.
      await c.prisma.resignation.updateMany({
        where: { id: again },
        data: { status: 'submitted' },
      });
      await status('inactive');
      await c
        .post(`resignations/${again}/decide`, hr.token, {
          accept: true,
          lastDay: monday,
          note: null,
        })
        .expect(409);

      // Onboarding ends nothing, so it stays open to them.
      await c
        .post('checklists', hiring.token, { employeeId: worker.id, kind: 'onboarding' })
        .expect(201);
    });

    it('nobody accepts their own resignation, and a withdrawn one is closed', async () => {
      const send = (who: Someone) =>
        c.post('resignations', who.token, { reason: 'Time for a change', lastDay: monday });
      const own = (await send(hr).expect(201)).body.id;
      await c
        .post(`resignations/${own}/decide`, hr.token, { accept: true, lastDay: monday, note: null })
        .expect(403);
      await c.post(`resignations/${own}/withdraw`, worker.token).expect(404);
      await c.post(`resignations/${own}/withdraw`, hr.token).expect(201);
      await c
        .post(`resignations/${own}/decide`, owner.token, {
          accept: true,
          lastDay: monday,
          note: null,
        })
        .expect(409);
    });

    it('keeps candidates out of the audit log and erases them on request', async () => {
      const opening = (
        await c
          .post('openings', hr.token, {
            title: 'Packing helper',
            about: null,
            departmentId: ops,
            employmentType: 'part_time',
            wanted: 1,
            status: 'open',
          })
          .expect(201)
      ).body.id;
      const phone = c.phone();
      const person = {
        openingId: opening,
        name: 'Candidate Kumar',
        email: 'candidate@example.com',
        phone,
        stage: 'applied',
        notes: null,
      };
      const { id } = (await c.post('candidates', hr.token, person).expect(201)).body;
      await c.post(`candidates/${id}`, hr.token, { ...person, stage: 'interview' }).expect(201);
      const audit = JSON.stringify(
        await c.prisma.adminAuditLog.findMany({ where: { targetId: id } }),
      );
      expect(audit).toContain('interview');
      expect(audit).not.toContain('Kumar');
      expect(audit).not.toContain(phone);
      await c.post(`candidates/${id}/erase`, hr.token).expect(201);
      expect(await c.prisma.candidate.findUniqueOrThrow({ where: { id } })).toMatchObject({
        name: 'Removed',
        email: null,
        phone: null,
      });
      await c.get('hiring', head.token).expect(403);
    });
  });

  it('runs a review: own part, manager part as a draft, then shared', async () => {
    await c
      .post('review-rounds', hr.token, {
        name: 'Test quarter',
        kind: 'quarterly',
        from: addDays(today, -60),
        to: today,
      })
      .expect(201);
    const reviews = async (who: Someone) => (await c.get('reviews', who.token).expect(200)).body;
    const mine = (await reviews(worker)).mine[0];
    expect(mine).toMatchObject({ isMe: true, reviewer: { id: head.id }, manager: null });
    const text = { went: 'Boxes went well', improve: 'Labels on time', goals: null };
    await c.post(`reviews/${mine.id}/self`, colleague.token, text).expect(404);
    await c.post(`reviews/${mine.id}/self`, worker.token, text).expect(201);
    const write = (token: string, share: boolean) =>
      c.post(`reviews/${mine.id}/manager`, token, { ...text, rating: 4, share });
    await write(worker.token, true).expect(403);
    await write(otherHead.token, true).expect(404);
    await write(head.token, false).expect(201);
    expect((await reviews(worker)).mine[0].manager).toBeNull();
    // Whoever runs the round doesn't read an unshared draft either.
    const seen = (await reviews(hr)).toWrite.find((r: { id: string }) => r.id === mine.id);
    expect(seen.manager).toBeNull();
    await c.post(`reviews/${mine.id}/acknowledge`, worker.token).expect(404);
    await write(head.token, true).expect(201);
    expect((await reviews(worker)).mine[0].manager).toMatchObject({ rating: 4 });
    await c.post(`reviews/${mine.id}/acknowledge`, worker.token).expect(201);
    await write(head.token, true).expect(409);
    // A colleague never sees it.
    expect(JSON.stringify(await reviews(colleague))).not.toContain('Boxes went well');
  });

  it('reports only the people someone may see, and downloads safely', async () => {
    const q = `from=${addDays(today, -30)}&to=${today}`;
    await c.prisma.employee.update({
      where: { id: colleague.id },
      data: { name: '=HYPERLINK("x")' },
    });
    for (const kind of ['headcount', 'tasks', 'points', 'leave', 'attendance', 'turnover']) {
      await c.get(`reports/${kind}?${q}`, worker.token).expect(403);
      const all = (await c.get(`reports/${kind}?${q}`, hr.token).expect(200)).body;
      const some = (await c.get(`reports/${kind}?${q}`, head.token).expect(200)).body;
      expect(
        some.rows.every((r: { department: string }) => r.department === 'Operations'),
        kind,
      ).toBe(true);
      if (kind !== 'turnover') expect(all.rows.length).toBeGreaterThan(some.rows.length);
      expect(JSON.stringify(all)).not.toContain('+91');
    }
    await c.get(`reports/tasks?${q}&departmentId=${marketing}`, head.token).expect(403);
    const file = await c.get(`reports/headcount/csv?${q}`, hr.token).expect(200);
    expect(file.headers['content-type']).toContain('text/csv');
    expect(file.text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(await c.prisma.adminAuditLog.count({ where: { action: 'report.downloaded' } })).toBe(1);
  });

  it('gives everyone their own first page', async () => {
    const mine = (await c.get('home', worker.token).expect(200)).body;
    expect(mine.me).toMatchObject({ id: worker.id });
    expect(mine.waiting).toEqual([]);
    const boss = (await c.get('home', head.token).expect(200)).body;
    expect(boss.heads).toEqual([{ id: ops, name: 'Operations' }]);
    expect(boss.waiting.map((w: { text: string }) => w.text)).toContain('Leave requests');
    // The owner without an employee record.
    const none = (await c.get('home', owner.token).expect(200)).body;
    expect(none.me).toBeNull();
    const lead = (await c.get('leadership', worker.token).expect(200)).body;
    expect(lead).toMatchObject({ people: expect.any(Array), milestones: [] });
  });
});
