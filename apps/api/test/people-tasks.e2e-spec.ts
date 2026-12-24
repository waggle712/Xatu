import type { INestApplication } from '@nestjs/common';
import { addDays, todayIst } from '@xatu/shared';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TasksService } from '../src/modules/people/tasks.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { company, REASON } from './support/people.js';
import { openStream } from './support/routes.js';

type Company = ReturnType<typeof company>;
type Someone = Awaited<ReturnType<Company['employee']>>;

/** Tasks, reviews, points and the leaderboard: who may do what, and that points can't be faked. */
describe('Tasks and points (e2e)', () => {
  let app: INestApplication;
  let c: Company;
  let owner: { userId: string; token: string };
  let ops: string;
  let marketing: string;
  let finance: string;
  let head: Someone;
  let worker: Someone;
  let colleague: Someone;
  let otherHead: Someone;

  beforeAll(async () => {
    ({ app } = await createTestApp());
    c = company(app);
    owner = await c.staff();
    ops = await c.department('Operations');
    marketing = await c.department('Marketing');
    finance = await c.department('Finance and Accounts');
    head = await c.employee({ name: 'Head Of Ops', departmentId: ops });
    worker = await c.employee({ name: 'Worker One', departmentId: ops });
    colleague = await c.employee({ name: 'Worker Two', departmentId: ops });
    otherHead = await c.employee({ name: 'Head Of Marketing', departmentId: marketing });
    await c.prisma.department.update({ where: { id: ops }, data: { headId: head.id } });
    await c.prisma.department.update({ where: { id: marketing }, data: { headId: otherHead.id } });
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const task = (over: object = {}) => ({
    title: 'Pack the sample boxes',
    about: null,
    acceptance: null,
    departmentId: ops,
    assigneeId: worker.id,
    priority: 'medium',
    difficulty: 'intermediate',
    estimateHours: null,
    points: null,
    startOn: null,
    dueOn: addDays(todayIst(), 2),
    dependsOnIds: [],
    fileIds: [],
    draft: false,
    ...over,
  });
  const give = async (over: object = {}, token = head.token): Promise<string> =>
    (await c.post('tasks', token, task(over)).expect(201)).body.id;
  const move = (id: string, to: string, token: string, note: string | null = null) =>
    c.post(`tasks/${id}/move`, token, { to, note });
  const doIt = async (id: string, who = worker) => {
    await move(id, 'in_progress', who.token).expect(201);
    await move(id, 'submitted', who.token).expect(201);
  };
  const total = async (who: Someone) =>
    (await c.get('points', who.token).expect(200)).body.total as number;

  it('goes from given to approved, and only the approval gives the points', async () => {
    const before = await total(worker);
    const id = await give();
    const mine = await c.get(`tasks/${id}`, worker.token).expect(200);
    expect(mine.body).toMatchObject({ status: 'assigned', points: 20, overdue: false });
    expect(mine.body.code).toMatch(/^VAR-TASK-\d{4,}$/);
    expect(mine.body.may.moves.sort()).toEqual(['accepted', 'in_progress']);

    await move(id, 'accepted', worker.token).expect(201);
    await move(id, 'in_progress', worker.token).expect(201);
    await c.post(`tasks/${id}/progress`, worker.token, { progress: 60, stage: null }).expect(201);
    await c
      .post(`tasks/${id}/comments`, worker.token, { text: 'Half the boxes are ready' })
      .expect(201);
    await move(id, 'submitted', worker.token).expect(201);
    expect(await total(worker)).toBe(before);

    // The worker can't approve; neither can a colleague or another department's head.
    await move(id, 'approved', worker.token).expect(409);
    await move(id, 'approved', colleague.token).expect(404);
    await move(id, 'approved', otherHead.token).expect(404);
    expect(await total(worker)).toBe(before);

    await move(id, 'revision_requested', head.token).expect(409);
    await move(id, 'revision_requested', head.token, 'Please add labels').expect(201);
    await move(id, 'submitted', worker.token).expect(201);
    await move(id, 'approved', head.token, 'Lovely work').expect(201);
    expect(await total(worker)).toBe(before + 20);
    await move(id, 'completed', head.token).expect(201);

    const done = await c.get(`tasks/${id}`, head.token).expect(200);
    expect(done.body).toMatchObject({
      status: 'completed',
      progress: 100,
      approvedByName: 'Head Of Ops',
    });
    const kinds = done.body.events.map((e: { kind: string }) => e.kind);
    expect(kinds).toContain('comment');
    expect(kinds).toContain('progress');
    const notices = (await c.get('notices', worker.token).expect(200)).body;
    expect(notices.items.map((n: { title: string }) => n.title)).toContain(
      'Approved: Pack the sample boxes',
    );
  });

  it('awards a task once, even when two people approve at the same moment', async () => {
    const before = await total(worker);
    const id = await give({ points: 7 });
    await doIt(id);
    const tries = await Promise.all([
      move(id, 'approved', head.token),
      move(id, 'approved', owner.token),
      move(id, 'approved', head.token),
    ]);
    expect(tries.map((t) => t.status).sort()).toEqual([201, 409, 409]);
    expect(await total(worker)).toBe(before + 7);
    // Not even the database takes a second award, or a change to an old entry.
    await expect(
      c.prisma.pointEntry.create({
        data: {
          employeeId: worker.id,
          kind: 'award',
          points: 7,
          taskId: id,
          reason: 'Again',
          byId: owner.userId,
        },
      }),
    ).rejects.toThrow();
  });

  it('nobody reviews their own work, not even a head or the owner', async () => {
    const id = await give({ assigneeId: head.id });
    await doIt(id, head);
    for (const to of ['approved', 'under_review'])
      await move(id, to, head.token)
        .expect(403)
        .expect((r) => expect(r.body.error.message).toMatch(/own work/));
    expect((await c.get(`tasks/${id}`, head.token)).body.may.moves).not.toContain('approved');

    const boss = await c.employee({ name: 'Owner Who Works', role: 'super_admin' });
    const own = await give({ assigneeId: boss.id }, owner.token);
    await doIt(own, boss);
    await move(own, 'approved', boss.token).expect(403);
    await move(own, 'approved', owner.token).expect(201);
  });

  it('a head can not change a task they were given, nor choose what their own is worth', async () => {
    const id = await give({ assigneeId: head.id }, owner.token);
    const may = (await c.get(`tasks/${id}`, head.token)).body.may;
    expect(may.edit).toBe(false);
    expect(may.moves).not.toContain('cancelled');
    await c.post(`tasks/${id}`, head.token, task({ assigneeId: head.id, points: 500 })).expect(403);
    await c.post(`tasks/${id}`, head.token, task({ assigneeId: head.id })).expect(403);
    await move(id, 'cancelled', head.token, 'I would rather not').expect(403);

    // The same while it is only a draft someone else wrote for them.
    const draft = await give({ assigneeId: head.id, draft: true, points: 30 }, owner.token);
    await c
      .post(`tasks/${draft}`, head.token, task({ assigneeId: head.id, points: 30, title: 'Easy' }))
      .expect(403);
    await move(draft, 'assigned', head.token).expect(409);
    await move(draft, 'assigned', owner.token).expect(201);

    // A task for themselves is fine, at the usual points.
    await c.post('tasks', head.token, task({ assigneeId: head.id, points: 500 })).expect(403);
    const own = await give({ assigneeId: head.id });
    await c
      .post(`tasks/${own}`, head.token, task({ assigneeId: head.id, points: 500 }))
      .expect(403);
    // Nor by taking over a task that was made for someone else.
    const dear = await give({ points: 400 });
    await c
      .post(`tasks/${dear}`, head.token, task({ assigneeId: head.id, points: 400 }))
      .expect(403);
    await c
      .post(`tasks/${own}`, head.token, task({ assigneeId: head.id, title: 'Mine' }))
      .expect(201);
    await move(own, 'cancelled', head.token, 'Not needed any more').expect(201);
  });

  it('keeps tasks inside the department', async () => {
    // A plain employee can't give tasks.
    await c.post('tasks', worker.token, task({ assigneeId: colleague.id })).expect(403);
    // A head gives to their own people, for their own department.
    await c.post('tasks', head.token, task({ assigneeId: otherHead.id })).expect(403);
    await c
      .post('tasks', head.token, task({ departmentId: marketing, assigneeId: otherHead.id }))
      .expect(403);
    const theirs = await give({ departmentId: marketing, assigneeId: otherHead.id }, owner.token);
    await c.get(`tasks/${theirs}`, head.token).expect(404);
    await c.post(`tasks/${theirs}`, head.token, task()).expect(404);
    await c.post(`tasks/${theirs}/comments`, worker.token, { text: 'Hello' }).expect(404);

    const id = await give();
    await c.get(`tasks/${id}`, colleague.token).expect(404);
    const list = (await c.get('tasks?view=managed', head.token).expect(200)).body;
    expect(list.items.every((t: { department: { id: string } }) => t.department.id === ops)).toBe(
      true,
    );
    // Asking for the managed list without managing anyone shows nothing.
    const none = (await c.get('tasks?view=managed', worker.token).expect(200)).body;
    expect(none.items).toEqual([]);
    expect(none.counts.all).toBe(0);
  });

  it('gives finance tasks only to people who belong to finance', async () => {
    const extra = await c.employee({ name: 'Finance Helper', departmentId: ops });
    const wanted = task({ departmentId: finance, assigneeId: extra.id });
    await c
      .post('tasks', owner.token, wanted)
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('members_only'));
    await c.prisma.employeeDepartment.create({
      data: { employeeId: extra.id, departmentId: finance },
    });
    await c.post('tasks', owner.token, wanted).expect(201);
  });

  it('a team lead manages the people below them, and nobody else', async () => {
    const lead = await c.employee({ name: 'Team Lead', departmentId: marketing });
    const report = await c.employee({ departmentId: marketing, managerId: lead.id });
    const below = await c.employee({ departmentId: marketing, managerId: report.id });
    const peer = await c.employee({ departmentId: marketing });
    const for_ = (assigneeId: string) => ({ departmentId: marketing, assigneeId });
    const id = await give(for_(report.id), lead.token);
    await give(for_(below.id), lead.token);
    await c.post('tasks', lead.token, task(for_(peer.id))).expect(403);
    await c.post('tasks', lead.token, task(for_(lead.id))).expect(403);
    await doIt(id, report);
    await move(id, 'approved', lead.token).expect(201);
  });

  it('waits for the tasks it depends on, and refuses a circle', async () => {
    const first = await give({ title: 'Buy the boxes' });
    const second = await give({ dependsOnIds: [first] });
    await move(second, 'in_progress', worker.token)
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('waiting'));
    await c
      .post(`tasks/${first}`, head.token, task({ dependsOnIds: [second] }))
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('circle'));
    await doIt(first);
    await move(first, 'approved', head.token).expect(201);
    await move(second, 'in_progress', worker.token).expect(201);
  });

  it('keeps a handed-in task as agreed, and a changed person starts again', async () => {
    const id = await give({ points: 5 });
    await c
      .post(`tasks/${id}`, head.token, task({ assigneeId: colleague.id, points: 9 }))
      .expect(201);
    await c.get(`tasks/${id}`, worker.token).expect(404);
    const now = (await c.get(`tasks/${id}`, colleague.token).expect(200)).body;
    expect(now).toMatchObject({ status: 'assigned', points: 9, progress: 0 });
    // The assignee can't change what the task is worth.
    await c.post(`tasks/${id}`, colleague.token, task({ points: 500 })).expect(403);
    await doIt(id, colleague);
    await c.post(`tasks/${id}`, head.token, task({ points: 100 })).expect(409);
  });

  it('shows drafts only to whoever manages them', async () => {
    const id = await give({ draft: true });
    await c.get(`tasks/${id}`, worker.token).expect(404);
    const mine = (await c.get('tasks', worker.token).expect(200)).body.items;
    expect(mine.map((t: { id: string }) => t.id)).not.toContain(id);
    await move(id, 'assigned', head.token).expect(201);
    await c.get(`tasks/${id}`, worker.token).expect(200);
  });

  it('counts and lists what is overdue', async () => {
    const late = await c.employee({ departmentId: ops });
    const id = await give({ assigneeId: late.id });
    await c.prisma.task.update({
      where: { id },
      data: { dueOn: new Date(addDays(todayIst(), -1)) },
    });
    const list = (await c.get('tasks?tab=overdue', late.token).expect(200)).body;
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ id, overdue: true });
    expect(list.counts).toMatchObject({ all: 1, todo: 1, overdue: 1 });
  });

  it('corrects points only by new entries, never your own', async () => {
    const keeper = await c.employee({
      name: 'Points Keeper',
      grants: [{ permission: 'points.manage', departmentId: null }],
    });
    const someone = await c.employee({ departmentId: ops });
    await c.post('points/adjust', worker.token, { employeeId: worker.id, points: 50 }).expect(403);
    await c.post('points/adjust', head.token, { employeeId: worker.id, points: 50 }).expect(403);
    await c.post('points/adjust', keeper.token, { employeeId: keeper.id, points: 50 }).expect(403);
    const entry = (
      await c
        .post('points/adjust', keeper.token, { employeeId: someone.id, points: 50 })
        .expect(201)
    ).body.id;
    expect(await total(someone)).toBe(50);
    await c.post(`points/${entry}/reverse`, keeper.token).expect(201);
    await c.post(`points/${entry}/reverse`, keeper.token).expect(409);
    expect(await total(someone)).toBe(0);
    const view = (await c.get(`points?employeeId=${someone.id}`, keeper.token).expect(200)).body;
    expect(view.items.map((i: { kind: string }) => i.kind)).toEqual(['reversal', 'adjustment']);
    expect(
      await c.prisma.adminAuditLog.count({
        where: { action: 'points.adjusted', targetId: someone.id },
      }),
    ).toBe(1);
  });

  it("shows someone's points only to those who manage them", async () => {
    await c.get(`points?employeeId=${worker.id}`, colleague.token).expect(403);
    await c.get(`points?employeeId=${worker.id}`, otherHead.token).expect(403);
    await c.get(`points?employeeId=${worker.id}`, head.token).expect(200);
  });

  it('ranks by points, shares a place, and follows the visibility setting', async () => {
    const a = await c.employee({ name: 'Rank A', departmentId: marketing });
    const b = await c.employee({ name: 'Rank B', departmentId: marketing });
    const none = await c.employee({ name: 'No Points', departmentId: marketing });
    for (const who of [a, b])
      await c.post('points/adjust', owner.token, { employeeId: who.id, points: 400 }).expect(201);
    for (const period of ['week', 'month', 'quarter', 'all']) {
      const { body } = await c
        .get(`leaderboard?period=${period}&departmentId=${marketing}`, a.token)
        .expect(200);
      const rows = body.rows as { rank: number; employee: { name: string }; isMe: boolean }[];
      expect(rows.filter((r) => r.rank === 1)).toHaveLength(2);
      expect(rows.map((r) => r.employee.name)).not.toContain('No Points');
      expect(rows.find((r) => r.isMe)?.employee.name).toBe('Rank A');
    }
    const settings = (await c.get('settings', owner.token).expect(200)).body;
    const save = (leaderboardFor: string) =>
      c.post('settings', owner.token, { ...settings, leaderboardFor }).expect(201);
    await save('leads');
    expect((await c.get('leaderboard', none.token)).body).toMatchObject({
      visible: false,
      rows: [],
    });
    expect((await c.get('leaderboard', head.token)).body.visible).toBe(true);
    await save('nobody');
    expect((await c.get('leaderboard', head.token)).body.visible).toBe(false);
    expect((await c.get('leaderboard', owner.token)).body.visible).toBe(true);
    await save('everyone');
  });

  it('earns the first-task achievement from the approval, once', async () => {
    const fresh = await c.employee({ departmentId: ops });
    for (let i = 0; i < 2; i++) {
      const id = await give({ assigneeId: fresh.id });
      await doIt(id, fresh);
      await move(id, 'approved', head.token).expect(201);
    }
    const all = (await c.get('achievements', fresh.token).expect(200)).body;
    const first = all.find((a: { name: string }) => a.name === 'First Task Completed');
    expect(first).toMatchObject({ mine: 2 });
    expect(first.earnedAt).toBeTruthy();
    expect(await c.prisma.employeeAchievement.count({ where: { employeeId: fresh.id } })).toBe(1);
  });

  it('gives an achievement by a person only when it is that kind, never to yourself', async () => {
    const all = (await c.get('achievements', owner.token).expect(200)).body as {
      id: string;
      rule: string;
    }[];
    const given = all.find((a) => a.rule === 'given')!;
    const byRule = all.find((a) => a.rule === 'tasks_done')!;
    const keeper = await c.employee({
      grants: [{ permission: 'points.manage', departmentId: null }],
    });
    await c
      .post(`achievements/${given.id}/give`, keeper.token, { employeeId: keeper.id })
      .expect(403);
    await c
      .post(`achievements/${byRule.id}/give`, keeper.token, { employeeId: worker.id })
      .expect(400);
    await c
      .post(`achievements/${given.id}/give`, keeper.token, { employeeId: worker.id })
      .expect(201);
    await c
      .post(`achievements/${given.id}/give`, keeper.token, { employeeId: worker.id })
      .expect(409);
  });

  it('makes one task a day from a repeating one, and stops when asked', async () => {
    const who = await c.employee({ departmentId: ops });
    const today = todayIst();
    const {
      startOn: _s,
      dueOn: _d,
      dependsOnIds: _p,
      fileIds: _f,
      draft: _r,
      ...fields
    } = task({
      title: 'Check the stock',
      assigneeId: who.id,
    }) as Record<string, unknown>;
    const made = await c
      .post('repeats', head.token, { ...fields, every: 'daily', firstOn: today, dueInDays: 0 })
      .expect(201);
    const tasks = app.get(TasksService);
    await tasks.runRepeats();
    await tasks.runRepeats();
    const count = () => c.prisma.task.count({ where: { repeatId: made.body.id } });
    expect(await count()).toBe(1);
    // Five days without a server make one task, for the latest day.
    await tasks.runRepeats(addDays(today, 5));
    expect(await count()).toBe(2);
    const last = await c.prisma.task.findFirstOrThrow({
      where: { repeatId: made.body.id },
      orderBy: { startOn: 'desc' },
    });
    expect(last.startOn!.toISOString().slice(0, 10)).toBe(addDays(today, 5));
    await c.post(`repeats/${made.body.id}/stop`, otherHead.token).expect(404);
    await c.post(`repeats/${made.body.id}/stop`, head.token).expect(201);
    await tasks.runRepeats(addDays(today, 9));
    expect(await count()).toBe(2);
  });

  it('keeps files with the task, for those who see it', async () => {
    const png = (
      await sharp({ create: { width: 8, height: 8, channels: 3, background: '#0A3323' } })
        .png()
        .toBuffer()
    ).toString('base64');
    const upload = (token: string, over: object = {}) =>
      c.post('files', token, { name: 'boxes.png', type: 'image/png', data: png, ...over });
    // What it says it is has to be what it is.
    await upload(worker.token, {
      data: Buffer.from('<script>1</script>').toString('base64'),
    }).expect(400);
    const file = (await upload(worker.token).expect(201)).body.id as string;
    await c.get(`files/${file}`, worker.token).expect(200);
    await c.get(`files/${file}`, colleague.token).expect(404);
    const id = await give();
    // Someone else's upload can't be attached.
    await c
      .post(`tasks/${id}/comments`, head.token, { text: 'See this', fileIds: [file] })
      .expect(404);
    await c
      .post(`tasks/${id}/comments`, worker.token, { text: 'See this', fileIds: [file] })
      .expect(201);
    await c.get(`files/${file}`, head.token).expect(200);
    await c.get(`files/${file}`, colleague.token).expect(404);
    await c.get(`files/${randomUUID()}`, worker.token).expect(404);
  });

  it('tells an open console at once, without saying what changed', async () => {
    const seen = await openStream(app, worker.token, () => give({ title: 'A secret title' }));
    expect(seen.status).toBe(200);
    expect(seen.text).toContain('data: changed');
    expect(seen.text).not.toContain('secret');
  });

  it('a muted kind of notice is not stored', async () => {
    const quiet = await c.employee({ departmentId: ops });
    await c.post('notices/prefs', quiet.token, { muted: ['task'] }).expect(201);
    await give({ assigneeId: quiet.id });
    const { body } = await c.get('notices', quiet.token).expect(200);
    expect(body).toMatchObject({ unread: 0, items: [], muted: ['task'] });
  });

  it("shows a department's work only to those who manage it", async () => {
    const forHead = (await c.get(`departments/${ops}`, head.token).expect(200)).body;
    expect(forHead.work.counts.all).toBeGreaterThan(0);
    const forWorker = (await c.get(`departments/${ops}`, worker.token).expect(200)).body;
    expect(forWorker.work).toBeNull();
    expect(forWorker.members.length).toBeGreaterThan(2);
    expect(JSON.stringify(forWorker)).not.toContain('+91');
  });

  it('refuses a change without a reason', async () => {
    await c
      .post('points/adjust', owner.token, { employeeId: worker.id, points: 5, reason: 'x' })
      .expect(400);
    expect(REASON.length).toBeGreaterThan(7);
  });
});
