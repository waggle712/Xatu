/**
 * Creates or updates the "Pilot launch" dashboard in PostHog (prompt 30). Safe to run again:
 * the dashboard and each insight are found by name and updated in place.
 *
 *   POSTHOG_PERSONAL_API_KEY=phx_... POSTHOG_PROJECT_ID=12345 \
 *   POSTHOG_APP_HOST=https://eu.posthog.com pnpm --filter api launch:dashboard
 *
 * The personal API key needs dashboard and insight write scope. It is never stored in the repo
 * or in the API's environment; pass it on the command line from your password manager.
 */
import { LAUNCH_DASHBOARD_NAME, launchInsights } from '../src/analytics/launch-dashboard.js';

const key = process.env.POSTHOG_PERSONAL_API_KEY;
const project = process.env.POSTHOG_PROJECT_ID;
// The key is only ever sent to PostHog Cloud over HTTPS.
const host = (() => {
  const url = new URL(process.env.POSTHOG_APP_HOST ?? 'https://eu.posthog.com');
  if (
    url.protocol !== 'https:' ||
    !['eu.posthog.com', 'us.posthog.com', 'app.posthog.com'].includes(url.hostname)
  ) {
    console.error('POSTHOG_APP_HOST must be https://eu.posthog.com or https://us.posthog.com.');
    process.exit(1);
  }
  return url.origin;
})();
if (!key || !project) {
  console.error('Set POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID.');
  process.exit(1);
}
const base = `${host}/api/projects/${project}`;

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  if (!res.ok)
    throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

type Page<T> = { results: T[] };

async function main(): Promise<void> {
  const dashboards = await api<Page<{ id: number; name: string; deleted?: boolean }>>(
    `/dashboards/?search=${encodeURIComponent(LAUNCH_DASHBOARD_NAME)}`,
  );
  const existing = dashboards.results.find((d) => d.name === LAUNCH_DASHBOARD_NAME && !d.deleted);
  const dashboard =
    existing ??
    (await api<{ id: number }>('/dashboards/', {
      method: 'POST',
      body: {
        name: LAUNCH_DASHBOARD_NAME,
        description:
          'Weekly repeat buyers and the pilot funnel. Built by apps/api/scripts/posthog-dashboard.ts.',
      },
    }));
  for (const insight of launchInsights()) {
    const found = await api<Page<{ id: number; name: string; dashboards: number[] }>>(
      `/insights/?search=${encodeURIComponent(insight.name)}`,
    );
    const mine = found.results.find(
      (i) => i.name === insight.name && i.dashboards.includes(dashboard.id),
    );
    const body = { ...insight, dashboards: [dashboard.id] };
    if (mine) await api(`/insights/${mine.id}/`, { method: 'PATCH', body });
    else await api('/insights/', { method: 'POST', body });
    console.log(`${mine ? 'updated' : 'created'}: ${insight.name}`);
  }
  console.log(`Dashboard: ${host}/project/${project}/dashboard/${dashboard.id}`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
