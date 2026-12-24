import { HttpStatus } from '@nestjs/common';
import { type EmployeeCard, LEFT_STATUSES } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { Prisma } from '../../generated/prisma/client.js';

export type Tx = Prisma.TransactionClient;
export const CURRENT = {
  status: { notIn: [...LEFT_STATUSES] },
} satisfies Prisma.EmployeeWhereInput;

export const conflict = (code: string, message: string) =>
  new AppError(code, message, HttpStatus.CONFLICT);
export const missing = (what: string) =>
  new AppError('not_found', `No such ${what}.`, HttpStatus.NOT_FOUND);

const ref = { select: { id: true, name: true } } as const;
export const cardInclude = {
  designation: { select: { id: true, name: true, level: true } },
  extraDesignations: { include: { designation: ref }, orderBy: { createdAt: 'asc' } },
  department: ref,
  extraDepartments: { include: { department: ref }, orderBy: { createdAt: 'asc' } },
  manager: ref,
} as const satisfies Prisma.EmployeeInclude;
export type CardRow = Prisma.EmployeeGetPayload<{ include: typeof cardInclude }>;

export const card = (e: CardRow): EmployeeCard => ({
  id: e.id,
  code: e.code,
  name: e.name,
  founderStatus: e.founderStatus,
  designation: e.designation,
  extraDesignations: e.extraDesignations.map((d) => d.designation),
  department: e.department,
  extraDepartments: e.extraDepartments.map((d) => d.department),
  responsibilities: e.responsibilities,
  managerId: e.managerId,
  managerName: e.manager?.name ?? null,
  workLocation: e.workLocation,
});

/** One organisation change at a time, so two can't together make a circle or an orphan. */
export const lockOrg = (tx: Tx) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('people.org'))`;

/** Turns the database's "already there" into words. */
export async function unique<T>(run: Promise<T>, message: string): Promise<T> {
  try {
    return await run;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      throw conflict('already_exists', message);
    throw e;
  }
}
