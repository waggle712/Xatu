import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { afterAll, describe, expect, it } from 'vitest';
import { ports, ROLLBACK_REF } from '../lib/config.ts';
import { compose, psql } from '../lib/docker.ts';
import { call, sleep, waitFor } from '../lib/http.ts';
import { devIdToken, newPhone } from '../lib/people.ts';
import { envFile, freshLimits, liveProduct, openShop, paidOrder } from '../lib/world.ts';

const REPO = join(import.meta.dirname, '..', '..', '..');
const RUNBOOK = join(REPO, 'docs', 'runbooks', 'restore.md');
const ROLLBACK_URL = `http://localhost:${ports.rollback}`;

const timings: { step: string; seconds: number; note: string }[] = [];
const seconds = (from: number) => Math.round((Date.now() - from) / 100) / 10;

/** Runs SQL against the restored database. */
const restored = (sql: string) => psql(envFile(), sql, 'postgres-restore');

/** Writes the measured timings into docs/runbooks/restore.md, between its markers. */
async function writeTimings(): Promise<void> {
  const text = readFileSync(RUNBOOK, 'utf8');
  const start = '<!-- prelaunch-timings:start -->';
  const end = '<!-- prelaunch-timings:end -->';
  const when = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date());
  const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: REPO,
    encoding: 'utf8',
  }).trim();
  const table = [
    start,
    `Last measured ${when} IST on the **local pre-launch stack** (Docker on a laptop, commit \`${commit}\`), not on RDS.`,
    '',
    '| Step | Time | Notes |',
    '| ---- | ---- | ----- |',
    ...timings.map((t) => `| ${t.step} | ${t.seconds} s | ${t.note} |`),
    end,
  ].join('\n');
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < 0) throw new Error('restore.md is missing the timing markers');
  const next = text.slice(0, a) + table + text.slice(b + end.length);
  const options = (await resolveConfig(RUNBOOK)) ?? {};
  writeFileSync(RUNBOOK, await format(next, { ...options, parser: 'markdown' }));
}

describe('13 DB point-in-time restore + API rollback', () => {
  afterAll(() => {
    compose(
      envFile(),
      [
        '--profile',
        'restore',
        '--profile',
        'rollback',
        'rm',
        '-sf',
        'postgres-restore',
        'api-rollback',
      ],
      {
        stdio: 'ignore',
      },
    );
  });

  it('restores the database to a moment between two orders: the first is there, the second is not', async () => {
    const shop = await openShop();
    const product = await liveProduct(shop, { stock: 5 });
    const before = await paidOrder(product, 1);

    await sleep(1_500);
    const target = psql(
      envFile(),
      `SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00'`,
    );
    await sleep(1_500);
    const after = await paidOrder(product, 1);
    // Close the current WAL segment and wait until it is archived, as RDS does continuously.
    const segment = psql(envFile(), 'SELECT pg_walfile_name(pg_switch_wal())');
    await waitFor(
      'the WAL segment to be archived',
      async () => psql(envFile(), 'SELECT last_archived_wal FROM pg_stat_archiver') >= segment,
      60_000,
    );

    // Archiving has never failed (a silent archive failure means no point-in-time recovery).
    expect(psql(envFile(), 'SELECT failed_count FROM pg_stat_archiver')).toBe('0');

    const t0 = Date.now();
    compose(
      envFile(),
      ['--profile', 'restore', 'up', '-d', '--force-recreate', 'postgres-restore'],
      {
        env: { RESTORE_TARGET_TIME: target },
      },
    );
    await waitFor(
      'the restored database to open for writes',
      async () => restored('SELECT pg_is_in_recovery()') === 'f',
      5 * 60_000,
      1_000,
    );
    timings.push({
      step: 'Point-in-time restore (base backup + WAL replay to the target, open for writes)',
      seconds: seconds(t0),
      note: `target ${target}`,
    });

    const t1 = Date.now();
    const count = (id: string) => restored(`SELECT count(*) FROM orders WHERE id = '${id}'`);
    expect(count(before.orderId)).toBe('1');
    expect(count(after.orderId)).toBe('0');
    // The restored copy is consistent: its ledger balances too.
    const unbalanced = restored(`
      SELECT count(*) FROM (
        SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
        HAVING SUM(CASE WHEN direction = 'debit' THEN amount_paise ELSE 0 END)
            <> SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE 0 END)) x`);
    expect(unbalanced).toBe('0');
    timings.push({
      step: 'Check the restored copy (marker orders, ledger balanced)',
      seconds: seconds(t1),
      note: 'first order present, second absent',
    });
  });

  it('the previous release starts against today’s database and serves sign-in and reads', async () => {
    const t0 = Date.now();
    // Previous release image, built from git (in production this is the previous ECR tag).
    let ref: string;
    try {
      ref = execFileSync('git', ['rev-parse', '--short', `${ROLLBACK_REF}^{commit}`], {
        cwd: REPO,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
    } catch {
      throw new Error(
        `PRELAUNCH_ROLLBACK_REF "${ROLLBACK_REF}" is not a commit here. Set it to the release ` +
          'running in production (a tag or commit), then run test 13 again.',
      );
    }
    const source = execFileSync('git', ['archive', '--format=tar', ref], {
      cwd: REPO,
      maxBuffer: 1024 * 1024 * 1024,
    });
    execFileSync(
      'docker',
      ['build', '-f', 'apps/api/Dockerfile', '--target', 'runtime', '-t', 'xatu-api:rollback', '-'],
      {
        cwd: REPO,
        input: source,
        stdio: ['pipe', 'ignore', 'inherit'],
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    const built = seconds(t0);

    const t1 = Date.now();
    compose(envFile(), ['--profile', 'rollback', 'up', '-d', '--force-recreate', 'api-rollback']);
    await waitFor(
      'the previous release to pass /health',
      async () => (await call('GET', '/health', { base: ROLLBACK_URL })).status === 200,
      3 * 60_000,
      1_000,
    );
    timings.push({
      step: 'API rollback: previous release up and healthy on the current schema',
      seconds: seconds(t1),
      note: `previous release ${ROLLBACK_REF} (${ref}); building that image took ${built} s (in production it is already in ECR)`,
    });

    // Sign-in writes a session row; reads go through the current schema.
    freshLimits();
    const phone = newPhone();
    const session = await call<{ accessToken: string }>('POST', '/auth/session', {
      base: ROLLBACK_URL,
      body: { firebaseIdToken: devIdToken(phone), language: 'en' },
    });
    expect(session.status).toBe(200);
    const me = await call('GET', '/me', { base: ROLLBACK_URL, token: session.body.accessToken });
    expect(me.status).toBe(200);
    expect((await call('GET', '/categories', { base: ROLLBACK_URL })).status).toBe(200);
    const shops = await call('GET', '/feed', {
      base: ROLLBACK_URL,
      token: session.body.accessToken,
    });
    expect(shops.status).toBeLessThan(500);

    // Roll forward again: the current release never stopped serving.
    expect((await call('GET', '/health')).status).toBe(200);
    await writeTimings();
  });
});
