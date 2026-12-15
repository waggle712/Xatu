'use client';

import { ListView } from '@/components/list-view';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

interface Issue {
  id: string;
  kind: string;
  entityId: string;
  details: unknown;
  createdAt: string;
}

export default function Reconciliation() {
  const list = useList<Issue>('reconciliation');
  return (
    <>
      <h1>Reconciliation report</h1>
      <p className="muted">
        Open problems found by the nightly checks (payments, ledger, settlements).
      </p>
      <ListView
        {...list}
        rowKey={(i) => i.id}
        empty="No open problems. Everything reconciles."
        columns={[
          { label: 'Problem', cell: (i) => i.kind.replaceAll('_', ' ') },
          { label: 'About', cell: (i) => <code>{i.entityId}</code> },
          { label: 'Details', cell: (i) => <code>{JSON.stringify(i.details)}</code> },
          { label: 'Found', cell: (i) => when(i.createdAt) },
        ]}
      />
    </>
  );
}
