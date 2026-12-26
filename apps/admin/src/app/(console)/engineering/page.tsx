'use client';

import type { EngOverview } from '@xatu/shared';
import { Bug, FlaskConical, GitPullRequest, Rocket, ShieldAlert, Siren } from 'lucide-react';
import Link from 'next/link';
import { amount, DeploymentLine, Out, Sha } from '@/components/engineering/bits';
import { useMay } from '@/components/staff-context';
import {
  Badge,
  Card,
  Empty,
  ErrorState,
  Kpi,
  Loading,
  MoreLink,
  Notice,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, calendarDay, count, plural } from '@/lib/client/format';

/** A number we don't have is said so; it is never shown as zero. */
const known = (n: number | null) => (n === null ? '—' : count(n));

export default function Engineering() {
  const { data: o, error, reload } = useData<EngOverview>('people/eng/overview');
  const seesCosts = useMay()('GET /admin/people/eng/costs');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!o) return <Loading tall />;
  const { code } = o;
  return (
    <>
      <PageHeader
        title="Engineering overview"
        lead="From GitHub, from our own servers and from what the team writes down. Nothing is estimated here."
      />
      <div className="stack loose">
        {o.incidents.length > 0 && (
          <Notice tone="bad">
            {plural(o.incidents.length, 'incident')} open:{' '}
            {o.incidents.map((i, n) => (
              <span key={i.id}>
                {n > 0 && ', '}
                <Link href={`/engineering/incidents/${i.id}`}>{i.title}</Link>
              </span>
            ))}
          </Notice>
        )}
        {o.checks.bad.length > 0 && (
          <Notice tone="bad">
            {o.checks.bad.map((b) => `${b.name}: ${b.note}`).join('. ')}.{' '}
            <Link href="/engineering/infrastructure">See servers and services</Link>
          </Notice>
        )}
        {code.problem && (
          <Notice tone="warn">
            {code.problem}
            {code.fetchedAt && ` The numbers from GitHub are from ${ago(code.fetchedAt)}.`}
          </Notice>
        )}
        {code.mainProtected === false && (
          <Notice tone="warn">
            Anyone who can push may change the main branch without a check. How to protect it:{' '}
            <Link href="/engineering/docs">Architecture and guides</Link>.
          </Notice>
        )}
        <div className="kpis">
          <Kpi
            label="Open bugs"
            icon={Bug}
            value={count(o.bugs.open)}
            note={o.bugs.mine > 0 ? `${count(o.bugs.mine)} yours to fix` : undefined}
            href="/engineering/bugs"
          />
          <Kpi
            label="Critical bugs"
            icon={ShieldAlert}
            value={count(o.bugs.critical)}
            alert={o.bugs.critical > 0}
            href="/engineering/bugs?severity=p0"
          />
          <Kpi
            label="Waiting for a tester"
            icon={FlaskConical}
            value={count(o.bugs.waitingForQa)}
            href="/engineering/qa"
          />
          <Kpi
            label="Open pull requests"
            icon={GitPullRequest}
            value={known(code.openPulls)}
            note={
              code.branches === null
                ? 'GitHub not read'
                : plural(code.branches, 'branch', 'branches')
            }
            href="/engineering/code?tab=pulls"
          />
          <Kpi
            label="Checks that fail now"
            icon={Siren}
            value={known(code.failedChecks)}
            alert={!!code.failedChecks}
            href="/engineering/code?tab=runs"
          />
        </div>
        <div className="grid cols-2">
          <Card
            title="On the servers"
            action={<MoreLink href="/engineering/deployments">All deployments</MoreLink>}
          >
            <ul className="mini-list bare">
              {o.staging ? (
                <DeploymentLine d={o.staging} />
              ) : (
                <li className="muted">No staging deployment is written down yet.</li>
              )}
              {o.production ? (
                <DeploymentLine d={o.production} />
              ) : (
                <li className="muted">Nothing was ever put into production.</li>
              )}
            </ul>
          </Card>
          <Card
            title="Next release"
            action={<MoreLink href="/engineering/releases">All releases</MoreLink>}
          >
            {o.release ? (
              <div className="between">
                <div>
                  <Link className="strong" href={`/engineering/releases/${o.release.id}`}>
                    Version {o.release.version}
                  </Link>
                  <p className="muted small">
                    {plural(o.release.bugs, 'bug')} in it,{' '}
                    {count(Object.values(o.release.signed).filter(Boolean).length)} of 3 signatures
                  </p>
                </div>
                <Status kind="release" value={o.release.status} />
              </div>
            ) : (
              <Empty small icon={Rocket} title="No release is being prepared" />
            )}
          </Card>
          <Card
            title="Newest checks"
            action={<MoreLink href="/engineering/code?tab=runs">All checks</MoreLink>}
          >
            {code.runs.length === 0 ? (
              <p className="muted">
                {code.fetchedAt ? 'No check ever ran.' : 'GitHub was not read.'}
              </p>
            ) : (
              <ul className="mini-list bare">
                {code.runs.map((r) => (
                  <li key={r.id}>
                    <div>
                      <Out href={r.url}>{r.name}</Out>
                      <p className="muted small break">
                        {r.branch}, {ago(r.startedAt)}
                      </p>
                    </div>
                    <Status kind="check" value={r.state} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card
            title="Newest changes on the main branch"
            action={<MoreLink href="/engineering/code">Code</MoreLink>}
          >
            {code.recent.length === 0 ? (
              <p className="muted">GitHub was not read.</p>
            ) : (
              <ul className="mini-list bare">
                {code.recent.map((c) => (
                  <li key={c.sha}>
                    <div>
                      <span className="break">{c.message}</span>
                      <p className="muted small">
                        <Sha commit={c.sha} url={c.url} /> {c.author}, {ago(c.at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card
            title="Who has how much"
            action={<MoreLink href="/engineering/team">Team</MoreLink>}
          >
            {o.workload.length === 0 ? (
              <p className="muted">Nobody has an open bug or task.</p>
            ) : (
              <ul className="mini-list bare">
                {o.workload.map((w) => (
                  <li key={w.person.id}>
                    <span>{w.person.name}</span>
                    <span className="muted small">
                      {plural(w.bugs, 'bug')}, {plural(w.tasks, 'task')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card
            title={seesCosts ? 'Costs and renewals' : 'Renewals'}
            action={seesCosts ? <MoreLink href="/engineering/costs">Costs</MoreLink> : undefined}
          >
            {o.costs?.map((c) => (
              <div key={c.currency} className="between">
                <span>Bills this month</span>
                <span className="row tight">
                  <span className="strong num">{amount(c.actualMinor, c.currency)}</span>
                  {c.budgetMinor !== null && c.actualMinor > c.budgetMinor && (
                    <Badge tone="bad">Over budget</Badge>
                  )}
                </span>
              </div>
            ))}
            {o.costs?.length === 0 && <p className="muted">No bill is entered yet.</p>}
            {o.renewals.length === 0 ? (
              <p className="muted small">Nothing with a known date renews in the next 60 days.</p>
            ) : (
              <ul className="mini-list bare">
                {o.renewals.map((r) => (
                  <li key={r.id}>
                    <span>{r.name}</span>
                    <Badge tone={r.autoRenew ? 'info' : 'warn'}>
                      {calendarDay(r.renewsOn, true)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
