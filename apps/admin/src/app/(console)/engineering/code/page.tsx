'use client';

import type { CodeView } from '@xatu/shared';
import { GitBranch, GitPullRequest, ListChecks } from 'lucide-react';
import { Out, Sha, Unknown, TopNotice } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { useFilters } from '@/components/ui/filters';
import {
  Badge,
  Card,
  ErrorState,
  Facts,
  Loading,
  PageHeader,
  Status,
  Tabs,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, day, plural } from '@/lib/client/format';

const TABS = {
  repository: 'Repository',
  branches: 'Branches',
  pulls: 'Pull requests',
  runs: 'Checks and builds',
};
type Tab = keyof typeof TABS;

export default function Code() {
  const { data: c, error, reload } = useData<CodeView>('people/eng/code');
  const { values, set } = useFilters(['tab']);
  const tab = (values.tab in TABS ? values.tab : 'repository') as Tab;
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!c) return <Loading tall />;
  const n: Record<Tab, number | undefined> = {
    repository: undefined,
    branches: c.branches.length,
    pulls: c.pulls.filter((p) => p.state === 'open').length,
    runs: undefined,
  };
  const table = { state: 'ready' as const, error: '', reload, more: null };
  const main = c.branches.find((b) => b.name === c.repository?.defaultBranch);
  return (
    <>
      <PageHeader
        title="Code and checks"
        lead={
          c.fetchedAt
            ? `Read from GitHub ${ago(c.fetchedAt)}. Changes are made there, not here.`
            : 'Read from GitHub. Changes are made there, not here.'
        }
      />
      {c.problem && <TopNotice tone="warn">{c.problem}</TopNotice>}
      <Tabs
        label="Show"
        value={tab}
        onChange={(t) => set({ tab: t === 'repository' ? '' : t })}
        tabs={(Object.keys(TABS) as Tab[]).map((t) => ({ value: t, label: TABS[t], n: n[t] }))}
      />
      {tab === 'repository' && (
        <div className="grid cols-2">
          <Card title="Repository">
            {c.repository ? (
              <Facts
                items={[
                  [
                    'Name',
                    <Out key="n" href={c.repository.url}>
                      {c.repository.name}
                    </Out>,
                  ],
                  [
                    'Who can read it',
                    c.repository.visibility === 'public' ? 'Everyone' : 'Only invited people',
                  ],
                  ['Main branch', c.repository.defaultBranch],
                  [
                    'Main branch protected',
                    main ? (
                      main.protected ? (
                        <Badge tone="good">Yes</Badge>
                      ) : (
                        <Badge tone="warn">No</Badge>
                      )
                    ) : (
                      <Unknown />
                    ),
                  ],
                  ['Last push', ago(c.repository.pushedAt)],
                  ['Read with a key', c.withKey ? 'Yes, read-only' : 'No, as any visitor'],
                ]}
              />
            ) : (
              <Unknown>GitHub could not be read, so nothing is shown.</Unknown>
            )}
          </Card>
          <Card title="Newest changes on the main branch">
            <ul className="mini-list bare">
              {c.commits.map((x) => (
                <li key={x.sha}>
                  <div>
                    <span className="break">{x.message}</span>
                    <p className="muted small">
                      <Sha commit={x.sha} url={x.url} /> {x.author}, {ago(x.at)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            {c.commits.length === 0 && <Unknown />}
          </Card>
          <Card title="Releases on GitHub">
            {c.releases.length === 0 ? (
              <p className="muted">
                {c.fetchedAt ? 'None was ever published there.' : 'Not known.'}
              </p>
            ) : (
              <ul className="mini-list bare">
                {c.releases.map((r) => (
                  <li key={r.url}>
                    <Out href={r.url}>{r.name}</Out>
                    <span className="muted small">{day(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      {tab === 'branches' && (
        <ListView
          {...table}
          items={c.branches}
          caption="Branches"
          rowKey={(b) => b.name}
          empty="No branches to show"
          emptyIcon={GitBranch}
          columns={[
            { label: 'Branch', cell: (b) => <span className="break strong">{b.name}</span> },
            {
              label: 'Newest commit',
              cell: (b) => (
                <Sha
                  commit={b.commit}
                  url={c.repository && `${c.repository.url}/commit/${b.commit}`}
                />
              ),
            },
            {
              label: 'Pull request',
              cell: (b) => {
                const p = c.pulls.find((x) => x.from === b.name && x.state === 'open');
                return p ? (
                  <Out href={p.url}>#{p.number}</Out>
                ) : (
                  <span className="muted">None open</span>
                );
              },
            },
            {
              label: 'Protected',
              end: true,
              cell: (b) => (b.protected ? <Badge tone="good">Yes</Badge> : <Badge>No</Badge>),
            },
          ]}
        />
      )}
      {tab === 'pulls' && (
        <ListView
          {...table}
          items={[...c.pulls].sort(
            (a, b) => Number(b.state === 'open') - Number(a.state === 'open'),
          )}
          caption="Pull requests"
          rowKey={(p) => String(p.number)}
          empty="No pull requests to show"
          emptyIcon={GitPullRequest}
          columns={[
            {
              label: 'Pull request',
              cell: (p) => (
                <>
                  <span className="break">
                    <Out href={p.url}>
                      #{p.number} {p.title}
                    </Out>
                  </span>
                  <div className="muted small break">
                    {p.from} into {p.into}
                  </div>
                </>
              ),
            },
            { label: 'By', wide: true, cell: (p) => p.author ?? <Unknown /> },
            {
              label: 'Reviewers asked',
              wide: true,
              cell: (p) =>
                p.state === 'open' ? plural(p.reviewersAsked, 'person', 'people') : '—',
            },
            { label: 'Changed', cell: (p) => ago(p.updatedAt) },
            {
              label: 'State',
              end: true,
              cell: (p) =>
                p.draft && p.state === 'open' ? (
                  <Badge>Draft</Badge>
                ) : (
                  <Status kind="pull" value={p.state} />
                ),
            },
          ]}
        />
      )}
      {tab === 'runs' && (
        <ListView
          {...table}
          items={c.runs}
          caption="Checks and builds"
          rowKey={(r) => String(r.id)}
          empty="No checks to show"
          emptyIcon={ListChecks}
          columns={[
            {
              label: 'Check',
              cell: (r) => (
                <>
                  <Out href={r.url}>{r.name}</Out>
                  <div className="muted small break">{r.branch}</div>
                </>
              ),
            },
            {
              label: 'Commit',
              wide: true,
              cell: (r) => (
                <Sha
                  commit={r.commit}
                  url={c.repository && `${c.repository.url}/commit/${r.commit}`}
                />
              ),
            },
            { label: 'Started', cell: (r) => ago(r.startedAt) },
            {
              label: 'Took',
              wide: true,
              cell: (r) =>
                r.minutes === null ? '—' : r.minutes === 0 ? 'Under a minute' : `${r.minutes} min`,
            },
            { label: 'Result', end: true, cell: (r) => <Status kind="check" value={r.state} /> },
          ]}
        />
      )}
    </>
  );
}
