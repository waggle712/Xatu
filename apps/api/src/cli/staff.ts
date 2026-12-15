// Staff roles, until the admin console (prompt 20) exists. Run inside the API container:
//   node dist/src/cli/staff.js grant --phone +91XXXXXXXXXX --role support --by +91YYYYYYYYYY --reason "New support hire"
// The very first staff member must be a super_admin and needs no --by. Every grant is audited.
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
  if (positionals[0] !== 'grant')
    throw new Error('Usage: staff grant --phone ... --role ... --reason ...');
  const role = staffRoleSchema.parse(values.role);
  if (!values.phone || !values.reason) throw new Error('--phone and --reason are required');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const s = await app
      .get(StaffService)
      .grant({ phone: values.phone, role, byPhone: values.by, reason: values.reason });
    console.log(`Granted ${s.role} (staff ${s.id})`);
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
