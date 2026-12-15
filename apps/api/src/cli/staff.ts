// Staff roles and authenticators. Run inside the API container:
//   node dist/src/cli/staff.js grant --phone +91XXXXXXXXXX --role support --by +91YYYYYYYYYY --reason "New support hire"
//   node dist/src/cli/staff.js deactivate --phone +91XXXXXXXXXX --by +91YYYYYYYYYY --reason "Left the team"
//   node dist/src/cli/staff.js reset-mfa --phone +91XXXXXXXXXX --by +91YYYYYYYYYY --reason "Lost phone"
// The very first staff member must be a super_admin and needs no --by. Everything is audited;
// deactivate and reset-mfa need a super_admin (--by) and end the person's console sessions.
import './no-workers.js';
import '../instrument.js';
import 'reflect-metadata';
import { parseArgs } from 'node:util';

async function main(): Promise<void> {
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('../app.module.js');
  const { StaffService } = await import('../modules/admin/staff.service.js');
  const { staffRoleSchema } = await import('@xatu/shared');
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      phone: { type: 'string' },
      role: { type: 'string' },
      by: { type: 'string' },
      reason: { type: 'string' },
    },
  });
  const command = positionals[0];
  if (!['grant', 'deactivate', 'reset-mfa'].includes(command ?? '')) {
    throw new Error(
      'Usage: staff grant|deactivate|reset-mfa --phone ... [--role ...] --by ... --reason ...',
    );
  }
  if (!values.phone || !values.reason) throw new Error('--phone and --reason are required');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const staff = app.get(StaffService);
    if (command === 'grant') {
      const role = staffRoleSchema.parse(values.role);
      const s = await staff.grant({
        phone: values.phone,
        role,
        byPhone: values.by,
        reason: values.reason,
      });
      console.log(`Granted ${s.role} (staff ${s.id})`);
    } else {
      if (!values.by) throw new Error('--by (a super_admin phone) is required');
      const { PrismaService } = await import('../prisma/prisma.service.js');
      const prisma = app.get(PrismaService);
      const target = await prisma.user.findUnique({
        where: { phone: values.phone },
        include: { staffMember: true },
      });
      const by = await prisma.user.findUnique({ where: { phone: values.by } });
      if (!target?.staffMember || !by) throw new Error('Unknown staff member or --by user');
      if (command === 'deactivate')
        await staff.deactivate(target.staffMember.id, by.id, values.reason);
      else await staff.resetMfa(target.staffMember.id, by.id, values.reason);
      console.log(`${command} done for staff ${target.staffMember.id}`);
    }
  } finally {
    await app.close();
  }
}

main().then(
  () => process.exit(0),
  (err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
