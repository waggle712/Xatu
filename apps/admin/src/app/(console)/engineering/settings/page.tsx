'use client';

import type { EngSetupView } from '@xatu/shared';
import Link from 'next/link';
import { WHERE, TopNotice } from '@/components/engineering/bits';
import { Badge, Card, ErrorState, Loading, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';

export default function DevOpsSettings() {
  const { data: s, error, reload } = useData<EngSetupView>('people/eng/setup');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!s) return <Loading tall />;
  return (
    <>
      <PageHeader
        title="DevOps settings"
        lead={`Which settings are filled in here: ${WHERE[s.environment]}. Values are never shown, and can’t be changed here.`}
      />
      <TopNotice>
        Keys are kept in AWS Secrets Manager and entered there by hand. Who may do what is on each{' '}
        <Link href="/engineering/team">person’s page</Link>, the budget is under{' '}
        <Link href="/engineering/costs">costs</Link>, and rules for branches are on GitHub.
      </TopNotice>
      <div className="grid cols-2">
        {s.groups.map((g) => (
          <Card key={g.name} title={g.name} note={g.about}>
            <ul className="mini-list bare">
              {g.items.map((i) => (
                <li key={i.key}>
                  <div>
                    <span className="break">{i.key}</span>
                    <p className="muted small">{i.note}</p>
                  </div>
                  <Badge tone={i.set ? 'good' : 'neutral'}>{i.set ? 'Set' : 'Not set'}</Badge>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
