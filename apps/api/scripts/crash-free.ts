/**
 * Launch gate (prompt 30): crash-free sessions for an app release must be at least 99.5%.
 * Reads Sentry's release health; exits 1 below the target or with too few sessions to tell.
 *
 *   SENTRY_AUTH_TOKEN=... SENTRY_ORG=... SENTRY_PROJECT=... \
 *   pnpm --filter api launch:crash-free -- xatu@0.1.0 [days=7] [minSessions=500]
 *
 * The token needs `org:read` and `project:read` only.
 */
const TARGET = 99.5;
const [release, daysArg, minArg] = process.argv.slice(2).filter((a) => a !== '--');
const days = Number(daysArg ?? 7);
const minSessions = Number(minArg ?? 500);
const { SENTRY_AUTH_TOKEN: token, SENTRY_ORG: org, SENTRY_PROJECT: project } = process.env;
const host = (process.env.SENTRY_HOST ?? 'https://sentry.io').replace(/\/+$/, '');
if (!release || !token || !org || !project) {
  console.error(
    'Usage: SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT set; release as the argument (e.g. xatu@0.1.0).',
  );
  process.exit(2);
}

async function main(): Promise<void> {
  const projects = (await get(`/api/0/organizations/${org}/projects/`)) as {
    id: string;
    slug: string;
  }[];
  const p = projects.find((x) => x.slug === project);
  if (!p) throw new Error(`No Sentry project "${project}" in ${org}.`);
  const qs = new URLSearchParams({
    project: p.id,
    statsPeriod: `${days}d`,
    query: `release:${release}`,
    interval: '1d',
  });
  qs.append('field', 'sum(session)');
  qs.append('field', 'crash_free_rate(session)');
  const data = (await get(`/api/0/organizations/${org}/sessions/?${qs.toString()}`)) as {
    groups: { totals: Record<string, number | null> }[];
  };
  const totals = data.groups[0]?.totals ?? {};
  const sessions = totals['sum(session)'] ?? 0;
  const rate = totals['crash_free_rate(session)'];
  const pct = rate === null || rate === undefined ? null : Math.round(rate * 10_000) / 100;
  console.log(
    `${release}, last ${days} days: ${sessions} sessions, crash-free ${pct ?? 'n/a'}% (target ${TARGET}%)`,
  );
  if (sessions < minSessions) {
    console.error(`Not enough sessions to decide (need ${minSessions}). Keep the beta running.`);
    process.exit(1);
  }
  if (pct === null || pct < TARGET) {
    console.error('Below the launch target. Fix the top crashes in Sentry before promoting.');
    process.exit(1);
  }
  console.log('OK: meets the launch target.');
}

async function get(path: string): Promise<unknown> {
  const res = await fetch(`${host}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
});
