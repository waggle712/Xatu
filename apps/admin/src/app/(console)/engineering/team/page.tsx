'use client';

import { type EngTeamView, PERMISSIONS } from '@xatu/shared';
import { UsersRound } from 'lucide-react';
import { TopNotice } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { Person } from '@/components/people/bits';
import { Badge, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';

type Row = EngTeamView['people'][number];

export default function Team() {
  const { data, error, reload } = useData<EngTeamView>('people/eng/team');
  return (
    <>
      <PageHeader
        title="Engineering team"
        lead="Who may do what here, and how much each person has now."
      />
      <TopNotice>
        What someone may do is a permission a super admin gives on the person’s page. A title gives
        nothing by itself.
      </TopNotice>
      <ListView<Row>
        items={data?.people ?? []}
        state={error ? 'error' : data ? 'ready' : 'loading'}
        error={error}
        reload={reload}
        more={null}
        caption="Engineering team"
        rowKey={(p) => p.card.id}
        empty="Nobody has a part in engineering yet"
        emptyIcon={UsersRound}
        columns={[
          { label: 'Person', cell: (p) => <Person person={p.card} /> },
          {
            label: 'May',
            cell: (p) =>
              p.permissions.length === 0 ? (
                <span className="muted">No engineering permission of their own</span>
              ) : (
                <span className="row tight">
                  {p.permissions.map((x) => (
                    <Badge key={x}>{PERMISSIONS[x].label}</Badge>
                  ))}
                </span>
              ),
          },
          { label: 'Fixes', end: true, cell: (p) => p.bugs },
          { label: 'Checks', end: true, wide: true, cell: (p) => p.checking },
          { label: 'Tasks', end: true, cell: (p) => p.tasks },
        ]}
      />
    </>
  );
}
