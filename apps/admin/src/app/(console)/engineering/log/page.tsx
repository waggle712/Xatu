'use client';

import type { AdminAuditRow } from '@xatu/shared';
import { History } from 'lucide-react';
import { ListView } from '@/components/list-view';
import { Avatar, PageHeader, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { actionLabel } from '@/lib/client/labels';

export default function EngineeringLog() {
  const list = useList<AdminAuditRow>('people/eng/log');
  return (
    <>
      <PageHeader
        title="Engineering log"
        lead="Every change to releases, deployments, servers, incidents and costs, with its reason. Entries can’t be changed or deleted."
      />
      <ListView
        {...list}
        caption="Engineering log"
        rowKey={(a) => a.id}
        empty="Nothing was changed yet"
        emptyIcon={History}
        columns={[
          {
            label: 'Who and what',
            cell: (a) => (
              <Who
                photo={<Avatar name={a.adminName ?? 'S'} />}
                title={actionLabel(a.action)}
                sub={a.adminName ?? 'Someone'}
              />
            ),
          },
          { label: 'Reason', cell: (a) => <span className="pre">{a.reason ?? '—'}</span> },
          { label: 'When', end: true, cell: (a) => when(a.createdAt) },
        ]}
      />
    </>
  );
}
