'use client';

import type { BugsView, CodeView, ReleaseRow } from '@xatu/shared';
import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { Out, PLACES } from '@/components/engineering/bits';
import {
  Card,
  Empty,
  ErrorState,
  Loading,
  MoreLink,
  Notice,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago } from '@/lib/client/format';

/** What a tester has in front of them, and what the automatic checks said. */
export default function Qa() {
  const bugs = useData<BugsView>('people/eng/bugs?show=qa');
  const releases = useData<ReleaseRow[]>('people/eng/releases');
  const code = useData<CodeView>('people/eng/code');
  const error = bugs.error || releases.error;
  if (error)
    return (
      <ErrorState
        message={error}
        retry={() => {
          bugs.reload();
          releases.reload();
        }}
      />
    );
  if (!bugs.data || !releases.data) return <Loading tall />;
  const waiting = releases.data.filter((r) => r.status === 'candidate');
  return (
    <>
      <PageHeader
        title="Testing"
        lead="A fix counts only after someone else tried it. A release goes out only after QA signed it."
      />
      <div className="grid cols-2">
        <Card
          title="Bugs to check"
          note="Fixed by a developer, not yet tried by a tester."
          action={<MoreLink href="/engineering/bugs?show=qa">All</MoreLink>}
        >
          {bugs.data.items.length === 0 ? (
            <Empty small icon={FlaskConical} title="Nothing waits for a check" />
          ) : (
            <ul className="mini-list bare">
              {bugs.data.items.map((b) => (
                <li key={b.id}>
                  <div>
                    <Link className="row-link strong" href={`/engineering/bugs/${b.id}`}>
                      {b.title}
                    </Link>
                    <p className="muted small">
                      {b.code}, {PLACES[b.place]}, {b.qa?.name ?? 'any tester'}
                    </p>
                  </div>
                  <Status kind="severity" value={b.severity} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Releases to check"
          action={<MoreLink href="/engineering/releases">All releases</MoreLink>}
        >
          {waiting.length === 0 ? (
            <p className="muted">No release waits for a check.</p>
          ) : (
            <ul className="mini-list bare">
              {waiting.map((r) => (
                <li key={r.id}>
                  <Link className="row-link strong" href={`/engineering/releases/${r.id}`}>
                    Version {r.version}
                  </Link>
                  <span className="muted small">
                    {r.signed.qa === undefined
                      ? 'QA has not signed'
                      : r.signed.qa
                        ? 'QA signed'
                        : 'QA said no'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Automatic checks"
          note="Unit tests, database tests, builds and the search for keys run on GitHub for every change."
          action={<MoreLink href="/engineering/code?tab=runs">All</MoreLink>}
        >
          {code.data?.problem && <Notice tone="warn">{code.data.problem}</Notice>}
          {code.error && <p className="muted">{code.error}</p>}
          <ul className="mini-list bare">
            {code.data?.runs.slice(0, 10).map((r) => (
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
        </Card>
      </div>
    </>
  );
}
