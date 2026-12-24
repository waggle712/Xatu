import type { INestApplication } from '@nestjs/common';
import type { Grant } from '@xatu/shared';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { StaffRole } from '../../src/generated/prisma/client.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { clearRateLimits, signInNewUser, staffSession } from './app.js';

export const REASON = 'Made up for a test';

/** A small made-up company. Nobody in it exists. */
export function company(app: INestApplication) {
  const prisma = app.get(PrismaService);
  const http = () => request(app.getHttpServer());

  const get = (path: string, token: string) =>
    http().get(`/admin/people/${path}`).set('Authorization', `Bearer ${token}`);
  const post = (path: string, token: string, body: object = {}) =>
    http()
      .post(`/admin/people/${path}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', randomUUID())
      .send({ reason: REASON, ...body });

  const department = async (name: string) =>
    (await prisma.department.findUniqueOrThrow({ where: { name } })).id;
  const designation = async (name: string) =>
    (await prisma.designation.findUniqueOrThrow({ where: { name } })).id;

  const input = (over: object = {}) => ({
    name: 'Test Person',
    email: null,
    phone: null,
    founderStatus: null,
    designationId: null,
    extraDesignationIds: [],
    departmentId: null,
    extraDepartmentIds: [],
    responsibilities: null,
    joiningDate: null,
    employmentType: null,
    workLocation: null,
    reason: REASON,
    ...over,
  });
  const phone = () => `+91${randomInt(6, 10)}${String(randomInt(0, 1e9)).padStart(9, '0')}`;

  /** The owner: a super admin of the marketplace, without an employee record unless asked. */
  async function staff(role: StaffRole = 'super_admin') {
    await clearRateLimits(app);
    const u = await signInNewUser(app);
    await prisma.staffMember.create({ data: { userId: u.userId, role } });
    return { userId: u.userId, token: await staffSession(app, u.token) };
  }

  /** An employee who can sign in, with no marketplace role unless given one. */
  async function employee(
    over: {
      name?: string;
      departmentId?: string;
      managerId?: string;
      grants?: Grant[];
      role?: StaffRole;
    } = {},
  ) {
    await clearRateLimits(app);
    const u = await signInNewUser(app);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: u.userId } });
    await prisma.staffMember.create({ data: { userId: u.userId, role: over.role ?? null } });
    const [seq] = await prisma.$queryRaw<{ n: bigint }[]>`SELECT nextval('employee_code_seq') AS n`;
    const e = await prisma.employee.create({
      data: {
        code: `VAR-EMP-${String(seq!.n).padStart(4, '0')}`,
        name: over.name ?? `Person ${seq!.n}`,
        phone: user.phone,
        userId: u.userId,
        departmentId: over.departmentId ?? null,
        managerId: over.managerId ?? null,
        permissions: {
          create: (over.grants ?? []).map((g) => ({ ...g, grantedById: u.userId })),
        },
      },
    });
    return {
      id: e.id,
      code: e.code,
      name: e.name,
      phone: user.phone,
      userId: u.userId,
      token: await staffSession(app, u.token),
    };
  }

  return { prisma, http, get, post, department, designation, input, phone, staff, employee };
}
