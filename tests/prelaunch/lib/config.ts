import { join } from 'node:path';

/**
 * Where the suite runs. Today only the local stack (stack/compose.yml) is wired end to end;
 * see README.md "Running on staging" for what a staging run still needs.
 */
export const STACK_DIR = join(import.meta.dirname, '..', 'stack');
export const COMPOSE_FILE = join(STACK_DIR, 'compose.yml');
export const PROJECT = 'xatu-prelaunch';

const port = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

export const ports = {
  api: port('PRELAUNCH_API_PORT', 3300),
  fakes: port('PRELAUNCH_FAKES_PORT', 4599),
  pg: port('PRELAUNCH_PG_PORT', 5445),
  redis: port('PRELAUNCH_REDIS_PORT', 6391),
  rollback: port('PRELAUNCH_ROLLBACK_PORT', 3301),
  restore: port('PRELAUNCH_RESTORE_PORT', 5446),
};

export const API_URL = `http://localhost:${ports.api}`;
export const FAKES_URL = `http://localhost:${ports.fakes}`;

/** The release to roll back to in test 13. Set it to the image/commit running in production. */
export const ROLLBACK_REF = process.env.PRELAUNCH_ROLLBACK_REF ?? 'origin/feat/admin-console';
