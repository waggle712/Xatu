import { execFileSync, type ExecFileSyncOptions } from 'node:child_process';
import { COMPOSE_FILE, PROJECT } from './config.ts';

/** Runs `docker compose` for the pre-launch project; returns stdout. Throws on failure. */
export function compose(
  envFile: string,
  args: string[],
  opts: ExecFileSyncOptions & { env?: NodeJS.ProcessEnv } = {},
): string {
  const out = execFileSync(
    'docker',
    ['compose', '-p', PROJECT, '-f', COMPOSE_FILE, '--env-file', envFile, ...args],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
      ...opts,
      env: { ...process.env, ...opts.env },
    },
  );
  return String(out ?? '');
}

/** Runs SQL as the database owner inside the Postgres container (local stack only). */
export function psql(envFile: string, sql: string, service = 'postgres'): string {
  return compose(envFile, [
    'exec',
    '-T',
    service,
    'psql',
    '-U',
    'xatu',
    '-d',
    'xatu',
    '-v',
    'ON_ERROR_STOP=1',
    '-At',
    '-c',
    sql,
  ]).trim();
}

/** Sign-in and other endpoints are rate limited per IP; every test request comes from one. */
export function clearRateLimits(envFile: string): void {
  compose(envFile, [
    'exec',
    '-T',
    'redis',
    'sh',
    '-c',
    "redis-cli --scan --pattern 'rl:*' | xargs -r redis-cli del > /dev/null",
  ]);
}
