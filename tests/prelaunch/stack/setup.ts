// Vitest global setup: builds the API image, starts the local pre-launch stack, prepares the
// database the way a deploy does (migrations as owner, the app role, a base backup for
// point-in-time restore), then creates one console session per staff role.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestProject } from 'vitest/node';
import { API_URL, ports } from '../lib/config.ts';
import { clearRateLimits, compose, psql } from '../lib/docker.ts';
import { call, expectStatus, waitFor } from '../lib/http.ts';
import { signIn, type SignedIn } from '../lib/people.ts';
import { totp } from '../lib/totp.ts';

export type StaffRole = 'support' | 'ops' | 'finance' | 'admin' | 'super_admin';
export interface StaffMember extends SignedIn {
  /** The console session token (phone sign-in + authenticator code). */
  console: string;
  totpSecret: string;
}

declare module 'vitest' {
  interface ProvidedContext {
    envFile: string;
    ownerDbUrl: string;
    categoryId: string;
    staff: Record<StaffRole, StaffMember>;
  }
}

const secret = (bytes = 32) => randomBytes(bytes).toString('hex');
const REPO = join(import.meta.dirname, '..', '..', '..');

function buildImages(): void {
  if (process.env.PRELAUNCH_SKIP_BUILD === '1') return;
  for (const [target, tag] of [
    ['runtime', 'xatu-api:prelaunch'],
    ['migrate', 'xatu-api-migrate:prelaunch'],
  ]) {
    console.log(`[prelaunch] building ${tag}`);
    execFileSync(
      'docker',
      ['build', '-f', 'apps/api/Dockerfile', '--target', target!, '-t', tag!, '.'],
      { cwd: REPO, stdio: ['ignore', 'ignore', 'inherit'] },
    );
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  buildImages();

  const dir = mkdtempSync(join(tmpdir(), 'xatu-prelaunch-'));
  const envFile = join(dir, 'stack.env');
  const ownerPassword = secret(16);
  const env = {
    OWNER_DB_PASSWORD: ownerPassword,
    APP_DB_PASSWORD: secret(16),
    JWT_SECRET: secret(),
    RAZORPAY_KEY_ID: `rzp_test_Prelaunch${secret(4)}`,
    RAZORPAY_KEY_SECRET: secret(16),
    RAZORPAY_WEBHOOK_SECRET: secret(16),
    STAFF_MFA_KEY: randomBytes(32).toString('base64'),
    PICKUP_CODE_SECRET: secret(),
    PRELAUNCH_API_PORT: String(ports.api),
    PRELAUNCH_FAKES_PORT: String(ports.fakes),
    PRELAUNCH_PG_PORT: String(ports.pg),
    PRELAUNCH_REDIS_PORT: String(ports.redis),
    PRELAUNCH_ROLLBACK_PORT: String(ports.rollback),
    PRELAUNCH_RESTORE_PORT: String(ports.restore),
  };
  writeFileSync(
    envFile,
    Object.entries(env)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n'),
    { mode: 0o600 },
  );

  console.log('[prelaunch] starting Postgres, Redis and the fakes');
  compose(envFile, ['down', '-v', '--remove-orphans'], { stdio: 'ignore' });
  compose(envFile, ['up', '-d', '--wait', 'postgres', 'redis', 'fakes']);

  console.log('[prelaunch] migrations (as owner), app role, category, base backup');
  compose(envFile, ['run', '--rm', 'migrate'], { stdio: ['ignore', 'ignore', 'inherit'] });
  psql(
    envFile,
    `CREATE ROLE xatu_api LOGIN PASSWORD '${env.APP_DB_PASSWORD}' IN ROLE xatu_app;
     INSERT INTO categories (id, slug, name_en, name_ta, updated_at)
       VALUES (gen_random_uuid(), 'terracotta', 'Terracotta', 'சுடுமண்', now())
       ON CONFLICT (slug) DO NOTHING;`,
  );
  const categoryId = psql(envFile, `SELECT id FROM categories WHERE slug = 'terracotta'`);
  compose(envFile, [
    'exec',
    '-T',
    'postgres',
    'pg_basebackup',
    '-U',
    'xatu',
    '-D',
    '/backups/base',
    '-X',
    'stream',
    '-c',
    'fast',
  ]);

  console.log('[prelaunch] starting the API and the worker');
  compose(envFile, ['up', '-d', 'api', 'worker']);
  await waitFor(
    'the API to be healthy',
    async () => (await call('GET', '/health')).status === 200,
    120_000,
  );

  console.log('[prelaunch] staff console sessions');
  const roles: StaffRole[] = ['super_admin', 'ops', 'support', 'finance', 'admin'];
  const staff = {} as Record<StaffRole, StaffMember>;
  for (const role of roles) {
    clearRateLimits(envFile);
    const person = await signIn();
    const by = role === 'super_admin' ? [] : ['--by', staff.super_admin.phone];
    compose(envFile, [
      'exec',
      '-T',
      'api',
      'node',
      'dist/src/cli/staff.js',
      'grant',
      '--phone',
      person.phone,
      '--role',
      role,
      ...by,
      '--reason',
      'Pre-launch test run',
    ]);
    const enrol = await expectStatus<{ secret: string }>(201, 'POST', '/admin/auth/mfa/enroll', {
      token: person.token,
    });
    const session = await expectStatus<{ token: string }>(201, 'POST', '/admin/auth/session', {
      token: person.token,
      body: { code: totp(enrol.secret) },
    });
    staff[role] = { ...person, console: session.token, totpSecret: enrol.secret };
  }

  project.provide('envFile', envFile);
  project.provide('ownerDbUrl', `postgresql://xatu:${ownerPassword}@localhost:${ports.pg}/xatu`);
  project.provide('categoryId', categoryId);
  project.provide('staff', staff);
  console.log(`[prelaunch] ready: ${API_URL}`);

  return async () => {
    if (process.env.PRELAUNCH_KEEP === '1') {
      console.log(`[prelaunch] stack left running (env file ${envFile})`);
      return;
    }
    compose(envFile, ['--profile', 'restore', '--profile', 'rollback', 'down', '-v'], {
      stdio: 'ignore',
    });
  };
}
