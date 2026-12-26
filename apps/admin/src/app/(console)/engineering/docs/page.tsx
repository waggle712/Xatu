'use client';

import type { CodeView } from '@xatu/shared';
import { Out } from '@/components/engineering/bits';
import { useFilters } from '@/components/ui/filters';
import { Card, Facts, Notice, PageHeader, Tabs } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';

const TABS = { architecture: 'Architecture', stack: 'Technology', guides: 'Guides' };
type Tab = keyof typeof TABS;

/** One row per part that really runs. Change it together with docs/engineering/architecture.md. */
const PARTS = [
  [
    'Phone app',
    'apps/mobile',
    'What buyers and makers use, on Android and iPhone. It shows and asks; it never decides.',
  ],
  [
    'Staff console',
    'apps/admin',
    'This website. It talks only to the API and keeps no data of its own.',
  ],
  ['API', 'apps/api', 'Every rule lives here: who may do what, money, orders and stock.'],
  [
    'Worker',
    'apps/api',
    'The same program as the API, started a second time. Sends notices, makes videos ready, cleans up.',
  ],
  [
    'Database',
    'apps/api/prisma',
    'PostgreSQL. The one place that is right. Changes to it only add, so an older version still works.',
  ],
  [
    'Short memory',
    'infra',
    'Redis. Waiting lines, limits and answers kept for minutes. Losing it loses no order and no money.',
  ],
] as const;
const OUTSIDE = [
  ['Razorpay', 'Payments. An order counts as paid only when Razorpay confirms it to our server.'],
  ['Cloudflare R2', 'Photos and videos. Phones send them there directly.'],
  ['Firebase', 'Proves a phone number at sign-in, and delivers notices to phones.'],
  ['AWS', 'The test server, its database and the place where keys are kept.'],
  ['GitHub', 'The code, and the checks that run on every change.'],
] as const;
const STACK = [
  ['Phone app', 'React Native with Expo, TypeScript', 'apps/mobile/package.json'],
  ['Staff console', 'Next.js, React, TypeScript', 'apps/admin/package.json'],
  ['API and worker', 'NestJS, Prisma, BullMQ, TypeScript', 'apps/api/package.json'],
  ['Shapes both sides share', 'Zod', 'packages/shared/package.json'],
  ['Database', 'PostgreSQL with PostGIS for distances', 'apps/api/prisma/schema.prisma'],
  ['One repository', 'pnpm workspaces and Turborepo', 'package.json'],
  ['Tests', 'Vitest for the API and console, Jest for the app', 'docs/engineering/qa.md'],
  ['Automatic checks', 'GitHub Actions', '.github/workflows/ci.yml'],
] as const;
const GUIDES = [
  ['First day', 'onboarding.md', 'Get it running on a laptop, and the first change.'],
  ['How it fits together', 'architecture.md', 'The parts, and what surprises newcomers.'],
  [
    'How we change code',
    'git-workflow.md',
    'Branches, pull requests, releases and urgent repairs.',
  ],
  ['Testing', 'qa.md', 'What is checked by itself and what by a person.'],
  ['Where things run', 'environments.md', 'Laptop, test server and production.'],
  ['Setting up GitHub', 'github-setup.md', 'Protecting the main branch and giving access.'],
] as const;

export default function Docs() {
  const { data: code } = useData<CodeView>('people/eng/code');
  const { values, set } = useFilters(['tab']);
  const tab = (values.tab in TABS ? values.tab : 'architecture') as Tab;
  const repo = code?.repository;
  const file = (path: string, text = path) =>
    repo ? <Out href={`${repo.url}/blob/${repo.defaultBranch}/${path}`}>{text}</Out> : text;
  return (
    <>
      <PageHeader
        title="Architecture and guides"
        lead="A short map. The full guides are beside the code, so they change together with it."
      />
      <Tabs
        label="Show"
        value={tab}
        onChange={(t) => set({ tab: t === 'architecture' ? '' : t })}
        tabs={(Object.keys(TABS) as Tab[]).map((t) => ({ value: t, label: TABS[t] }))}
      />
      {tab === 'architecture' && (
        <div className="grid cols-2">
          <Card title="Our own parts">
            <ul className="mini-list bare">
              {PARTS.map(([name, path, about]) => (
                <li key={name}>
                  <div>
                    <span className="strong">{name}</span>
                    <p>{about}</p>
                    <p className="muted small">{path}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card
            title="What we use from others"
            note="Which of them are switched on here is under DevOps settings."
          >
            <ul className="mini-list bare">
              {OUTSIDE.map(([name, about]) => (
                <li key={name}>
                  <div>
                    <span className="strong">{name}</span>
                    <p>{about}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
      {tab === 'stack' && (
        <Card
          title="What it is made with"
          note="Exact versions are in the files, never copied here, so this can’t be out of date."
        >
          <Facts
            items={STACK.map(([name, what, path]) => [
              name,
              <span key={name}>
                {what}
                <br />
                <span className="small break">{file(path)}</span>
              </span>,
            ])}
          />
        </Card>
      )}
      {tab === 'guides' && (
        <Card title="Guides">
          {code && !repo && (
            <Notice tone="warn">
              GitHub could not be read, so there are no links now. The guides are in the folder
              docs/engineering of the code.
            </Notice>
          )}
          <ul className="mini-list bare">
            {GUIDES.map(([name, path, about]) => (
              <li key={path}>
                <div>
                  <span className="strong">{file(`docs/engineering/${path}`, name)}</span>
                  <p className="muted small">{about}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
