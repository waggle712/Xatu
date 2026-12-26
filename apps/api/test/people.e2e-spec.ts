import type { INestApplication } from '@nestjs/common';
import type { EmployeeDetail, EmployeeRow, OrgView, PeopleOverview } from '@xatu/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearRateLimits, createTestApp } from './support/app.js';
import { company, REASON } from './support/people.js';

/** Employee records, the organisation and permissions, through the real routes. */
describe('Employees and the organisation (e2e)', () => {
  let app: INestApplication;
  let c: ReturnType<typeof company>;
  let owner: { token: string; userId: string };

  beforeAll(async () => {
    ({ app } = await createTestApp());
    c = company(app);
    owner = await c.staff();
  });
  beforeEach(async () => clearRateLimits(app));
  afterAll(async () => app.close());

  const add = async (over: object = {}, token = owner.token) =>
    (await c.post('employees', token, c.input(over)).expect(201)).body as {
      id: string;
      code: string;
    };
  const view = async (id: string, token = owner.token) =>
    (await c.get(`employees/${id}`, token).expect(200)).body as EmployeeDetail;

  it('gives each employee their own number and writes the audit log without the phone', async () => {
    const phone = c.phone();
    const [a, b] = await Promise.all([add({ name: 'Asha', phone }), add({ name: 'Bala' })]);
    expect(a.code).toMatch(/^VAR-EMP-\d{4}$/);
    expect(b.code).not.toBe(a.code);
    const log = await c.prisma.adminAuditLog.findFirstOrThrow({
      where: { targetId: a.id, action: 'employee.created' },
    });
    expect(log).toMatchObject({ adminId: owner.userId, reason: REASON });
    expect(JSON.stringify(log.after)).not.toContain(phone);
    // One person, one record.
    await c.post('employees', owner.token, c.input({ name: 'Asha again', phone })).expect(409);
  });

  it('keeps one person with two jobs as one record', async () => {
    const [tech, finance, cto] = await Promise.all([
      c.department('Technology and Development'),
      c.department('Finance and Accounts'),
      c.designation('Chief Technology Officer'),
    ]);
    const { id } = await add({
      name: 'Two Jobs',
      founderStatus: 'co_founder',
      designationId: cto,
      departmentId: tech,
      extraDepartmentIds: [finance],
      responsibilities: 'Finance',
    });
    const e = await view(id);
    expect(e).toMatchObject({
      founderStatus: 'co_founder',
      designation: { name: 'Chief Technology Officer', level: 3 },
      department: { name: 'Technology and Development' },
      extraDepartments: [{ name: 'Finance and Accounts' }],
      // The second responsibility gives no permission by itself.
      access: { signIn: 'never', grants: [] },
    });
    await c
      .post('employees', owner.token, c.input({ departmentId: tech, extraDepartmentIds: [tech] }))
      .expect(400);
  });

  it('shows contact details only to the person, their head and holders of the permission', async () => {
    const [ops, marketing] = await Promise.all([
      c.department('Operations'),
      c.department('Marketing'),
    ]);
    const head = await c.employee({ departmentId: ops });
    const mate = await c.employee({ departmentId: ops });
    const target = await c.employee({ departmentId: ops });
    const other = await c.employee({ departmentId: marketing });
    const dept = await c.prisma.department.findUniqueOrThrow({ where: { id: ops } });
    await c
      .post(`departments/${ops}`, owner.token, {
        name: dept.name,
        about: null,
        headId: head.id,
        active: true,
      })
      .expect(201);

    expect((await view(target.id, target.token)).private?.phone).toBe(target.phone);
    expect((await view(target.id, head.token)).private?.phone).toBe(target.phone);
    expect((await view(target.id, mate.token)).private).toBeNull();
    expect((await view(other.id, head.token)).private).toBeNull();
    // Permissions are nobody else's business, not even the head's.
    expect((await view(target.id, head.token)).access).toBeNull();
    const rows = (await c.get(`employees?departmentId=${ops}`, mate.token).expect(200)).body
      .items as EmployeeRow[];
    expect(rows.filter((r) => r.private).map((r) => r.id)).toEqual([mate.id]);
    // Typing a phone number finds nobody for a colleague.
    const found = await c.get(`employees?q=${target.phone.slice(3)}`, mate.token).expect(200);
    expect(found.body.items).toEqual([]);
    const scoped = (await c.get('overview', head.token).expect(200)).body as PeopleOverview;
    expect(scoped.byDepartment.map((d) => d.id)).toEqual([ops]);
    await c.get('employees?show=left', mate.token).expect(403);
  });

  it('refuses a circle in who reports to whom', async () => {
    const [a, b, d] = await Promise.all([add(), add(), add()]);
    await c.post(`employees/${b.id}/manager`, owner.token, { managerId: a.id }).expect(201);
    await c.post(`employees/${d.id}/manager`, owner.token, { managerId: b.id }).expect(201);
    for (const managerId of [a.id, b.id, d.id])
      await c.post(`employees/${a.id}/manager`, owner.token, { managerId }).expect(409);
    const org = (await c.get('org', owner.token).expect(200)).body as OrgView;
    expect(org.people.find((p) => p.id === d.id)?.managerId).toBe(b.id);
    expect(JSON.stringify(org)).not.toContain('phone');
  });

  it('lets nobody raise themselves', async () => {
    const hr = await c.employee({
      grants: [
        { permission: 'people.records.manage', departmentId: null },
        { permission: 'people.org.manage', departmentId: null },
      ],
    });
    await c.post(`employees/${hr.id}`, hr.token, c.input({ name: 'New me' })).expect(403);
    await c.post(`employees/${hr.id}/manager`, hr.token, { managerId: null }).expect(403);
    await c.post(`employees/${hr.id}/status`, hr.token, { status: 'on_leave' }).expect(403);
    await c
      .post(`employees/${hr.id}/permissions`, hr.token, {
        grants: [{ permission: 'finance.actions.approve', departmentId: null }],
      })
      .expect(403);
    const id = await c.department('Human Resources');
    await c
      .post(`departments/${id}`, hr.token, {
        name: 'Human Resources',
        about: null,
        headId: hr.id,
        active: true,
      })
      .expect(403);
    // Nor give a friend a department, or take a colleague under them.
    const friend = await c.employee();
    await c
      .post(`departments/${id}`, hr.token, {
        name: 'Human Resources',
        about: null,
        headId: friend.id,
        active: true,
      })
      .expect(403);
    await c.post(`employees/${friend.id}/manager`, hr.token, { managerId: hr.id }).expect(403);
    // Nor through someone who already reports to them.
    const between = await c.employee({ managerId: hr.id });
    await c.post(`employees/${friend.id}/manager`, hr.token, { managerId: between.id }).expect(403);
    // Someone's number is their sign-in, so what they may do can't be moved to another one.
    await c.prisma.staffMember.update({
      where: { userId: friend.userId },
      data: { active: false },
    });
    await c.prisma.department.update({ where: { id }, data: { headId: friend.id } });
    await c.post(`employees/${friend.id}`, hr.token, c.input({ phone: c.phone() })).expect(403);
    await c.prisma.department.update({ where: { id }, data: { headId: null } });
    // The owner's own employee record: other super admins change those.
    const boss = await c.employee({ role: 'super_admin' });
    await c.post(`employees/${boss.id}/permissions`, boss.token, { grants: [] }).expect(403);
  });

  it('gives permissions one by one, at once, and records before and after', async () => {
    const e = await c.employee();
    await c.http().get('/admin/settlements').set('Authorization', `Bearer ${e.token}`).expect(403);
    const grants = [{ permission: 'finance.settlements.view', departmentId: null }];
    await c.post(`employees/${e.id}/permissions`, owner.token, { grants }).expect(201);
    await c.http().get('/admin/settlements').set('Authorization', `Bearer ${e.token}`).expect(200);
    await c
      .http()
      .get('/admin/reconciliation')
      .set('Authorization', `Bearer ${e.token}`)
      .expect(403);
    await c.post(`employees/${e.id}/permissions`, owner.token, { grants: [] }).expect(201);
    await c.http().get('/admin/settlements').set('Authorization', `Bearer ${e.token}`).expect(403);
    const logs = await c.prisma.adminAuditLog.findMany({
      where: { targetId: e.id, action: 'employee.permissions' },
      orderBy: { id: 'asc' },
    });
    expect(logs.map((l) => [l.before, l.after])).toEqual([
      [{ grants: [] }, { grants }],
      [{ grants }, { grants: [] }],
    ]);
    // A company-wide permission can't be narrowed to a department by accident.
    await c
      .post(`employees/${e.id}/permissions`, owner.token, {
        grants: [{ ...grants[0], departmentId: await c.department('Marketing') }],
      })
      .expect(400);
  });

  it('turns sign-in on only with a phone number, and off at once', async () => {
    const { id } = await add();
    await c.post(`employees/${id}/access`, owner.token, { enabled: true }).expect(400);
    const phone = c.phone();
    await c.post(`employees/${id}`, owner.token, c.input({ phone })).expect(201);
    // A number that changed since the page was opened is not let in.
    await c
      .post(`employees/${id}/access`, owner.token, { enabled: true, phone: c.phone() })
      .expect(409);
    await c.post(`employees/${id}/access`, owner.token, { enabled: true, phone }).expect(201);
    const user = await c.prisma.user.findUniqueOrThrow({
      where: { phone },
      include: { staffMember: true },
    });
    expect(user.staffMember).toMatchObject({ active: true, role: null });
    // The number they sign in with can't be swapped under them.
    await c.post(`employees/${id}`, owner.token, c.input({ phone: c.phone() })).expect(409);

    const e = await c.employee();
    await c.get('org', e.token).expect(200);
    await c.post(`employees/${e.id}/access`, owner.token, { enabled: false }).expect(201);
    await c.get('org', e.token).expect(401);
  });

  it('ends sign-in, permissions and headship when someone leaves, and keeps the record', async () => {
    const dept = await c.department('Information and AI');
    const e = await c.employee({
      departmentId: dept,
      grants: [{ permission: 'finance.settlements.view', departmentId: null }],
    });
    await c.prisma.department.update({ where: { id: dept }, data: { headId: e.id } });
    await c.post(`employees/${e.id}/status`, owner.token, { status: 'resigned' }).expect(201);
    await c.get('org', e.token).expect(401);
    const after = await c.prisma.employee.findUniqueOrThrow({
      where: { id: e.id },
      include: { permissions: true, headOf: true },
    });
    expect(after).toMatchObject({ status: 'resigned', permissions: [], headOf: [] });
    const left = await c.get('employees?show=left', owner.token).expect(200);
    expect(left.body.items.map((r: EmployeeRow) => r.id)).toContain(e.id);
    // A staff account with their number that was never linked to the record ends too.
    const old = await c.staff('support');
    const { phone } = await c.prisma.user.findUniqueOrThrow({ where: { id: old.userId } });
    const unlinked = await add({ phone });
    await c
      .post(`employees/${unlinked.id}/status`, owner.token, { status: 'inactive' })
      .expect(201);
    await c.http().get('/admin/me').set('Authorization', `Bearer ${old.token}`).expect(401);
    // Coming back does not bring the old access back.
    await c.post(`employees/${e.id}/status`, owner.token, { status: 'active' }).expect(201);
    expect((await view(e.id)).access).toMatchObject({ signIn: 'off', grants: [] });
  });

  it('keeps departments and designations that are in use', async () => {
    const made = await c
      .post('departments', owner.token, {
        name: 'Test Lab',
        about: null,
        headId: null,
        active: true,
      })
      .expect(201);
    await c
      .post('departments', owner.token, {
        name: 'test lab',
        about: null,
        headId: null,
        active: true,
      })
      .expect(409);
    const { id } = await add({ departmentId: made.body.id });
    const close = { name: 'Test Lab', about: null, headId: null, active: false };
    await c.post(`departments/${made.body.id}`, owner.token, close).expect(409);
    await c.post(`employees/${id}`, owner.token, c.input()).expect(201);
    await c.post(`departments/${made.body.id}`, owner.token, close).expect(201);
    await c.post('employees', owner.token, c.input({ departmentId: made.body.id })).expect(404);
    await c.post('levels/7', owner.token, { name: 'Trainees' }).expect(201);
    await c
      .post('designations', owner.token, { name: 'Trainee', level: 7, active: true })
      .expect(201);
    await c.post('designations', owner.token, { name: 'Lost', level: 9, active: true }).expect(404);
  });
});
