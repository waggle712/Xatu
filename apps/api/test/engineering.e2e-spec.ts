import type { INestApplication } from '@nestjs/common';
import type { Permission } from '@xatu/shared';
import { randomInt } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetsService } from '../src/modules/engineering/assets.service.js';
import { ReleasesService } from '../src/modules/engineering/releases.service.js';
import { clearRateLimits, createTestApp } from './support/app.js';
import { company } from './support/people.js';

type Company = ReturnType<typeof company>;
type Someone = Awaited<ReturnType<Company['employee']>>;

/** Bugs, releases, deployments, incidents, servers and costs: the rules that hold on the server. */
describe('Engineering (e2e)', () => {
  let app: INestApplication;
  let c: Company;
  let lead: Someone;
  let dev: Someone;
  let tester: Someone;
  let cto: Someone;
  let money: Someone;
  let outsider: Someone;

  const holder = (name: string, ...permissions: Permission[]) =>
    c.employee({
      name,
      grants: permissions.map((permission) => ({ permission, departmentId: null })),
    });
  beforeAll(async () => {
    ({ app } = await createTestApp());
    c = company(app);
    lead = await holder(
      'Lead',
      'eng.bugs.manage',
      'eng.releases.manage',
      'eng.tech.sign',
      'eng.incidents.manage',
      'eng.inventory.manage',
    );
    dev = await holder('Dev', 'eng.view');
    tester = await holder('Tester', 'eng.qa.sign');
    cto = await holder('Technical Head', 'eng.release.approve');
    money = await holder('Money', 'eng.costs.manage');
    outsider = await c.employee({ name: 'Outsider' });
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const sha = () => Array.from({ length: 40 }, () => randomInt(16).toString(16)).join('');
  const version = () => `${randomInt(999)}.${randomInt(999)}.${randomInt(999)}`;
  const bug = (over: object = {}) => ({
    title: 'The bag stays empty',
    steps: 'Open a product and press Add',
    expected: 'It is in the bag',
    actual: 'The bag is empty',
    severity: 'p1',
    environment: 'staging',
    place: 'android',
    device: null,
    fileIds: [],
    ...over,
  });
  const report = async (over: object = {}) =>
    (await c.post('eng/bugs', dev.token, bug(over)).expect(201)).body as {
      id: string;
      code: string;
    };
  const give = (id: string, over: object = {}, by: { token: string } = lead) =>
    c.post(`eng/bugs/${id}`, by.token, {
      severity: 'p1',
      assigneeId: dev.id,
      qaId: tester.id,
      taskId: null,
      releaseId: null,
      ...over,
    });
  const move = (id: string, by: { token: string }, to: string, note: string | null = null) =>
    c.post(`eng/bugs/${id}/move`, by.token, { to, note });
  const release = (over: object = {}) => ({
    version: version(),
    kind: 'patch',
    apps: ['api'],
    commit: sha(),
    features: null,
    fixes: 'The bag works',
    knownIssues: null,
    rollback: 'Put the previous image back',
    ...over,
  });
  const sign = (
    id: string,
    by: Someone,
    kind: string,
    commit: string,
    revision = 1,
    approve = true,
  ) =>
    c.post(`eng/releases/${id}/sign`, by.token, {
      kind,
      commit,
      revision,
      approve,
      note: 'I checked it',
    });

  it('takes a bug from the report to the end, back once when the check fails', async () => {
    const b = await report();
    expect(b.code).toMatch(/^VAR-BUG-\d{4,}$/);
    await give(b.id, {}, dev).expect(403);
    await move(b.id, dev, 'in_progress').expect(409);
    await give(b.id).expect(201);
    const steps: [Someone, string, string | null, number][] = [
      [tester, 'in_progress', null, 409],
      [dev, 'in_progress', null, 201],
      [dev, 'fixed', null, 201],
      [dev, 'ready_for_qa', null, 201],
      [dev, 'testing', null, 409],
      [tester, 'testing', null, 201],
      [tester, 'rejected', null, 400],
      [tester, 'rejected', 'Still empty', 201],
      [dev, 'in_progress', null, 201],
      [dev, 'fixed', null, 201],
      [dev, 'ready_for_qa', null, 201],
      [tester, 'testing', null, 201],
      [tester, 'verified', 'Two products added, both there', 201],
      [tester, 'closed', null, 409],
      [lead, 'closed', null, 201],
    ];
    for (const [who, to, note, status] of steps)
      expect((await move(b.id, who, to, note)).status, `${who.name} → ${to}`).toBe(status);
    const { body } = await c.get(`eng/bugs/${b.id}`, dev.token).expect(200);
    expect(body).toMatchObject({
      status: 'closed',
      verification: 'Two products added, both there',
      reportedBy: 'Dev',
    });
    const path = (body.events as { kind: string; to: string }[])
      .filter((e) => e.kind === 'moved')
      .map((e) => e.to)
      .reverse();
    expect(path).toEqual([
      'assigned',
      'in_progress',
      'fixed',
      'ready_for_qa',
      'testing',
      'rejected',
      'in_progress',
      'fixed',
      'ready_for_qa',
      'testing',
      'verified',
      'closed',
    ]);
    // The history can't be rewritten, not even by the app itself.
    await expect(
      c.prisma.engEvent.updateMany({ where: { targetId: b.id }, data: { text: 'x' } }),
    ).rejects.toThrow();
  });

  it('never lets the person who fixed it say it is fixed, also after handing it over', async () => {
    const both = await holder('Both', 'eng.qa.sign');
    const b = await report();
    await give(b.id, { assigneeId: both.id }).expect(201);
    for (const to of ['in_progress', 'fixed', 'ready_for_qa'])
      await move(b.id, both, to).expect(201);
    await move(b.id, both, 'testing').expect(409);
    await give(b.id, { assigneeId: dev.id }).expect(201);
    await move(b.id, both, 'testing').expect(201);
    await move(b.id, both, 'verified', 'Looks fine').expect(403);
    await move(b.id, tester, 'verified', 'Checked by someone else').expect(201);
  });

  it('shows a bug picture to those who see bugs, and only takes pictures', async () => {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#0a3323' },
    })
      .png()
      .toBuffer();
    const up = await c
      .post('files', dev.token, {
        name: 'bag.png',
        type: 'image/png',
        data: png.toString('base64'),
      })
      .expect(201);
    const b = await report({ fileIds: [up.body.id] });
    const { body } = await c.get(`eng/bugs/${b.id}`, tester.token).expect(200);
    expect(body.files).toHaveLength(1);
    await c.get(`files/${up.body.id}`, tester.token).expect(200);
    await c.get(`files/${up.body.id}`, outsider.token).expect(404);
    // Somebody else's upload can't be attached.
    await c.post('eng/bugs', lead.token, bug({ fileIds: [up.body.id] })).expect(404);
  });

  it('keeps keys out of what people write', async () => {
    const key = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
    await c.post('eng/bugs', dev.token, bug({ steps: `Use ${key}` })).expect(400);
  });

  it('releases only after three different people signed this exact commit', async () => {
    const first = release();
    const { body: r } = await c.post('eng/releases', lead.token, first).expect(201);
    await c.post('eng/releases', dev.token, release()).expect(403);
    await c.post('eng/releases', lead.token, { ...release(), version: first.version }).expect(409);
    const b = await report();
    // Its first signatures are for revision 2: a bug joined.
    await give(b.id, { releaseId: r.id }).expect(201);

    await sign(r.id, cto, 'cto', first.commit, 2).expect(403);
    await sign(r.id, tester, 'tech', first.commit, 2).expect(403);
    await sign(r.id, tester, 'qa', sha(), 2).expect(409);
    // Its bug is not checked yet.
    const early = await sign(r.id, tester, 'qa', first.commit, 2).expect(409);
    expect(early.body.error.code).toBe('bugs_unchecked');
    for (const to of ['in_progress', 'fixed', 'ready_for_qa'])
      await move(b.id, dev, to).expect(201);
    await move(b.id, tester, 'testing').expect(201);
    await move(b.id, tester, 'verified', 'Works on the phone').expect(201);
    await sign(r.id, tester, 'qa', first.commit, 2).expect(201);
    await sign(r.id, lead, 'tech', first.commit, 2).expect(201);

    // Another commit: both have to look again.
    const second = { ...first, commit: sha() };
    await c.post(`eng/releases/${r.id}`, lead.token, second).expect(201);
    await sign(r.id, cto, 'cto', second.commit, 3).expect(403);
    await sign(r.id, tester, 'qa', second.commit, 3).expect(201);
    await sign(r.id, lead, 'tech', second.commit, 3).expect(201);

    const live = (commit: string) =>
      c.post('eng/deployments', lead.token, {
        app: 'api',
        environment: 'production',
        version: null,
        commit,
        branch: 'main',
        status: 'succeeded',
        healthy: true,
        releaseId: r.id,
        url: null,
        note: 'Put live by hand',
      });
    await live(second.commit).expect(409);
    const done = await sign(r.id, cto, 'cto', second.commit, 3).expect(201);
    expect(done.body).toEqual({ approved: true });
    await live(first.commit).expect(409);
    const finish = () => c.post(`eng/releases/${r.id}/finish`, lead.token, { to: 'released' });
    await finish().expect(409);
    await live(second.commit).expect(201);
    await finish().expect(201);

    // What was signed stays as it was signed.
    await c.post(`eng/releases/${r.id}`, lead.token, release()).expect(409);
    const { body } = await c.get(`eng/releases/${r.id}`, dev.token).expect(200);
    expect(body).toMatchObject({ status: 'released', signed: { qa: true, tech: true, cto: true } });
    expect(body.signatures.filter((s: { counts: boolean }) => s.counts)).toHaveLength(3);
    expect(body.signatures).toHaveLength(5);
    expect(body.deployments).toHaveLength(1);
  });

  it('asks for new signatures when the text of the same commit changes', async () => {
    const input = release();
    const { body: r } = await c.post('eng/releases', lead.token, input).expect(201);
    const save = (change: object) =>
      c.post(`eng/releases/${r.id}`, lead.token, { ...input, ...change }).expect(201);
    const signed = async () =>
      (await c.get(`eng/releases/${r.id}`, dev.token).expect(200)).body.signed as object;
    await sign(r.id, tester, 'qa', input.commit).expect(201);
    await sign(r.id, lead, 'tech', input.commit).expect(201);

    // Saved without a change: what was signed is still what is there.
    await save({});
    expect(await signed()).toEqual({ qa: true, tech: true });

    await save({ rollback: 'There is no way back' });
    expect(await signed()).toEqual({});
    await sign(r.id, cto, 'cto', input.commit, 2).expect(403);
    // The page of someone who still sees the old text.
    await sign(r.id, tester, 'qa', input.commit, 1).expect(409);

    // Another commit and back again does not bring the old signatures back.
    await save({ commit: sha() });
    await save({});
    expect(await signed()).toEqual({});
    await sign(r.id, tester, 'qa', input.commit, 4).expect(201);
    await sign(r.id, lead, 'tech', input.commit, 4).expect(201);
    const done = await sign(r.id, cto, 'cto', input.commit, 4).expect(201);
    expect(done.body).toEqual({ approved: true });
  });

  it('asks for new signatures when a bug joins or leaves the release', async () => {
    const input = release();
    const { body: r } = await c.post('eng/releases', lead.token, input).expect(201);
    const signed = async () =>
      (await c.get(`eng/releases/${r.id}`, dev.token).expect(200)).body.signed as object;
    const b = await report();
    await sign(r.id, tester, 'qa', input.commit).expect(201);
    await give(b.id, { releaseId: r.id }).expect(201);
    expect(await signed()).toEqual({});

    // The Tech Lead can sign with the bug in it, but not have it slip out afterwards.
    await sign(r.id, lead, 'tech', input.commit, 2).expect(201);
    // A change of the bug that leaves it in the release changes nothing for the release.
    await give(b.id, { releaseId: r.id, severity: 'p2' }).expect(201);
    expect(await signed()).toEqual({ tech: true });
    await give(b.id, { releaseId: null }).expect(201);
    expect(await signed()).toEqual({});
    await sign(r.id, tester, 'qa', input.commit, 2).expect(409);
    await sign(r.id, tester, 'qa', input.commit, 3).expect(201);
  });

  it('one person never signs twice, not even the owner', async () => {
    const owner = await c.staff();
    const input = release();
    const { body: r } = await c.post('eng/releases', owner.token, input).expect(201);
    const by = owner as unknown as Someone;
    await sign(r.id, by, 'qa', input.commit).expect(201);
    await sign(r.id, by, 'tech', input.commit).expect(403);
    await sign(r.id, lead, 'tech', input.commit).expect(201);
    await sign(r.id, by, 'cto', input.commit).expect(403);
  });

  it('writes down by itself which commit the server runs, once', async () => {
    const releases = app.get(ReleasesService);
    const commit = sha();
    expect(
      await Promise.all([
        releases.recordSelf(commit, 'staging'),
        releases.recordSelf(commit, 'staging'),
      ]),
    ).toContain(false);
    const { body } = await c.get('eng/deployments', dev.token).expect(200);
    const mine = body.items.filter((d: { commit: string }) => d.commit === commit);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ source: 'server', by: null, status: 'succeeded' });
  });

  it('follows a commit from the bug to the server', async () => {
    const commit = sha();
    const b = await report();
    await give(b.id).expect(201);
    const link = { bugId: b.id, releaseId: null, taskId: null, kind: 'commit', ref: commit };
    await c.post('eng/links', tester.token, link).expect(403);
    await c.post('eng/links', dev.token, link).expect(201);
    await c.post('eng/links', dev.token, link).expect(409);
    await app.get(ReleasesService).recordSelf(commit, 'staging');
    const { body } = await c.get(`eng/bugs/${b.id}`, dev.token).expect(200);
    expect(body.links[0].url).toMatch(new RegExp(`^https://github.com/.+/commit/${commit}$`));
    expect(body.deployments).toHaveLength(1);
  });

  it('shows and links a task only for someone who may see it', async () => {
    const owner = await c.staff();
    const departmentId = await c.department('Operations');
    const task = async (assigneeId: string): Promise<string> =>
      (
        await c
          .post('tasks', owner.token, {
            title: 'A private matter',
            about: null,
            acceptance: null,
            departmentId,
            assigneeId,
            priority: 'medium',
            difficulty: 'intermediate',
            estimateHours: null,
            points: null,
            startOn: null,
            dueOn: null,
            dependsOnIds: [],
            fileIds: [],
            draft: false,
          })
          .expect(201)
      ).body.id;
    const link = (taskId: string) => ({
      bugId: null,
      releaseId: null,
      taskId,
      kind: 'commit',
      ref: sha(),
    });
    const [hidden, own] = [await task(outsider.id), await task(dev.id)];
    const b = await report();
    for (const by of [dev, lead]) {
      await c.get(`eng/tasks/${hidden}/links`, by.token).expect(404);
      await c.post('eng/links', by.token, link(hidden)).expect(404);
    }
    await give(b.id, { taskId: hidden }).expect(404);
    expect((await c.get(`eng/bugs/${b.id}`, dev.token).expect(200)).body.task).toBeNull();

    const { body: added } = await c.post('eng/links', dev.token, link(own)).expect(201);
    // A release with the same commit names the task only to those who may see it.
    const { body: r } = await c.post('eng/releases', lead.token, release()).expect(201);
    const { ref } = await c.prisma.engLink.findUniqueOrThrow({ where: { id: added.id } });
    await c
      .post('eng/links', lead.token, { ...link(own), taskId: null, releaseId: r.id, ref })
      .expect(201);
    const tasks = async (by: Someone) =>
      (await c.get(`eng/releases/${r.id}`, by.token).expect(200)).body.tasks as { id: string }[];
    expect((await tasks(dev)).map((t) => t.id)).toEqual([own]);
    expect(await tasks(lead)).toEqual([]);

    const { body } = await c.get(`eng/tasks/${own}/links`, dev.token).expect(200);
    expect(body).toMatchObject({ mayAdd: true, items: [{ id: added.id }] });
    await c.post(`eng/links/${added.id}/remove`, lead.token, {}).expect(404);

    // Once someone who sees the task put it on the bug, others can change the bug and keep it.
    await give(b.id, { taskId: own }, owner).expect(201);
    await give(b.id, { taskId: own, severity: 'p2' }).expect(201);
  });

  it('ends an incident with what fixed it', async () => {
    const { body: i } = await c
      .post('eng/incidents', dev.token, {
        title: 'Nobody can sign in',
        severity: 'sev1',
        service: 'sign_in',
        environment: 'staging',
        impact: 'All testers are locked out',
        startedAt: new Date(Date.now() - 600_000).toISOString(),
      })
      .expect(201);
    expect(i.code).toMatch(/^VAR-INC-/);
    const change = (over: object, by = lead) =>
      c.post(`eng/incidents/${i.id}`, by.token, {
        status: 'investigating',
        severity: 'sev1',
        ownerId: dev.id,
        deploymentId: null,
        cause: null,
        resolution: null,
        postmortem: null,
        note: 'Reading the logs',
        ...over,
      });
    await change({}, dev).expect(403);
    await change({}).expect(201);
    await change({ status: 'resolved' }).expect(400);
    await change({ status: 'resolved', resolution: 'New key' }).expect(201);
    await change({ status: 'acknowledged' }).expect(409);
    const { body } = await c.get(`eng/incidents/${i.id}`, dev.token).expect(200);
    expect(body.resolvedAt).toBeTruthy();
  });

  const asset = (over: object = {}) => ({
    kind: 'subdomain',
    name: `t${randomInt(1e9)}.varorapp.com`,
    provider: 'Cloudflare',
    purpose: 'A test',
    environment: 'staging',
    status: 'active',
    verifiedOn: null,
    ownerId: null,
    renewsOn: null,
    autoRenew: null,
    url: null,
    secretRef: null,
    details: null,
    ...over,
  });

  it('looks only at our own addresses, and tells people when one stops answering', async () => {
    const assets = app.get(AssetsService);
    const look = vi
      .spyOn(assets, 'look')
      .mockResolvedValue({ ok: true, note: 'It answered with 200', certificateUntil: null });
    const { body: ours } = await c.post('eng/assets', lead.token, asset()).expect(201);
    const { body: other } = await c
      .post('eng/assets', lead.token, asset({ kind: 'server', name: '169.254.169.254' }))
      .expect(201);
    await c.post(`eng/assets/${ours.id}/check`, lead.token).expect(201);
    await c.post(`eng/assets/${other.id}/check`, lead.token).expect(409);
    await c.post(`eng/assets/${ours.id}/check`, dev.token).expect(403);
    look.mockResolvedValue({ ok: false, note: 'It did not answer', certificateUntil: null });
    const unread = () =>
      c.prisma.peopleNotice.count({
        where: { userId: lead.userId, title: { contains: 'problem' } },
      });
    const before = await unread();
    await assets.daily();
    expect(await unread()).toBeGreaterThan(before);
    const once = await unread();
    // Still down: said once, not every morning.
    await assets.daily();
    expect(await unread()).toBe(once);
    look.mockRestore();
  });

  it('reminds of a renewal on its days only', async () => {
    const assets = app.get(AssetsService);
    vi.spyOn(assets, 'look').mockResolvedValue({ ok: true, note: 'ok', certificateUntil: null });
    const name = `Domain ${randomInt(1e9)}`;
    await c
      .post('eng/assets', lead.token, asset({ kind: 'service', name, renewsOn: '2031-05-20' }))
      .expect(201);
    // Everyone who looks after the inventory hears it, so count per person.
    const said = () =>
      c.prisma.peopleNotice.groupBy({
        by: ['userId'],
        where: { title: { startsWith: name } },
        _count: true,
      });
    await assets.daily(new Date('2031-05-12T04:00:00Z'));
    expect(await said()).toEqual([]);
    await assets.daily(new Date('2031-05-13T04:00:00Z'));
    const told = await said();
    expect(told.length).toBeGreaterThan(0);
    expect(told.every((t) => t._count === 1)).toBe(true);
    vi.restoreAllMocks();
  });

  it('keeps costs for those who may see them, and never changes an entry', async () => {
    const month = `20${randomInt(40, 99)}-0${randomInt(1, 10)}`;
    const cost = (over: object = {}) => ({
      kind: 'actual',
      category: 'hosting',
      label: 'Server',
      assetId: null,
      every: 'monthly',
      amountMinor: 100_000,
      currency: 'INR',
      month,
      source: 'Bill 42',
      fileId: null,
      ...over,
    });
    await c.get('eng/costs', lead.token).expect(403);
    await c.post('eng/costs', lead.token, cost()).expect(403);
    await c.post('eng/budget', money.token, { currency: 'INR', monthlyMinor: 150_000 }).expect(201);
    const first = await c.post('eng/costs', money.token, cost()).expect(201);
    expect(first.body.overBudget).toBe(false);
    const second = await c.post('eng/costs', money.token, cost({ label: 'More' })).expect(201);
    expect(second.body.overBudget).toBe(true);
    const total = async () =>
      (await c.get(`eng/costs?month=${month}`, money.token).expect(200)).body.totals.find(
        (t: { currency: string }) => t.currency === 'INR',
      );
    expect(await total()).toMatchObject({ actualMinor: 200_000, budgetMinor: 150_000 });
    await c
      .post(`eng/costs/${second.body.id}/void`, money.token, { reason: 'Entered twice' })
      .expect(201);
    await c
      .post(`eng/costs/${second.body.id}/void`, money.token, { reason: 'Entered twice' })
      .expect(409);
    expect(await total()).toMatchObject({ actualMinor: 100_000 });
    await expect(
      c.prisma.engCost.update({ where: { id: first.body.id }, data: { amountMinor: 1n } }),
    ).rejects.toThrow();
    // The log of the others doesn't show costs either.
    const log = await c.get('eng/log', lead.token).expect(200);
    expect(log.body.items.some((r: { targetType: string }) => r.targetType === 'eng_cost')).toBe(
      false,
    );
  });

  it('shows the first page without a single made-up number', async () => {
    const { body } = await c.get('eng/overview', dev.token).expect(200);
    expect(body.costs).toBeNull();
    expect(body.bugs.open).toBeGreaterThan(0);
    await c.get('eng/overview', outsider.token).expect(403);
    const team = await c.get('eng/team', dev.token).expect(200);
    expect(team.body.people.map((p: { card: { name: string } }) => p.card.name)).toContain('Lead');
    const setup = await c.get('eng/setup', lead.token).expect(200);
    expect(JSON.stringify(setup.body)).not.toMatch(/secret-that|rzp_test_/);
    await c.get('eng/setup', dev.token).expect(403);
  });
});
