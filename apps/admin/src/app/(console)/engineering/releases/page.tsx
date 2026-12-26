'use client';

import type { ReleaseRow } from '@xatu/shared';
import { Plus, Tag } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { APPS, Sha } from '@/components/engineering/bits';
import { ReleaseForm } from '@/components/engineering/release-form';
import { ListView } from '@/components/list-view';
import { useMay } from '@/components/staff-context';
import { Button, PageHeader, Status } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago } from '@/lib/client/format';

export default function Releases() {
  const router = useRouter();
  const may = useMay()('POST /admin/people/eng/releases');
  const { data, error, reload } = useData<ReleaseRow[]>('people/eng/releases');
  const [write, setWrite] = useState(false);
  return (
    <>
      <PageHeader
        title="Releases"
        lead="What goes to customers, and the three people who said yes to exactly that."
        actions={
          may && (
            <Button variant="primary" icon={Plus} onClick={() => setWrite(true)}>
              New release
            </Button>
          )
        }
      />
      <ListView<ReleaseRow>
        items={data ?? []}
        state={error ? 'error' : data ? 'ready' : 'loading'}
        error={error}
        reload={reload}
        more={null}
        caption="Releases"
        rowKey={(r) => r.id}
        empty="No releases yet"
        emptyIcon={Tag}
        emptyNote="Older deployments were not made as releases, so none are shown."
        columns={[
          {
            label: 'Version',
            cell: (r) => (
              <>
                <Link className="row-link strong" href={`/engineering/releases/${r.id}`}>
                  {r.version}
                </Link>
                <div className="muted small">{r.apps.map((a) => APPS[a]).join(', ')}</div>
              </>
            ),
          },
          {
            label: 'Commit',
            wide: true,
            cell: (r) =>
              r.commit ? (
                <Sha commit={r.commit} url={r.commitUrl} />
              ) : (
                <span className="muted">Not chosen</span>
              ),
          },
          {
            label: 'Signed',
            cell: (r) => `${Object.values(r.signed).filter(Boolean).length} of 3`,
          },
          { label: 'Bugs fixed', wide: true, end: true, cell: (r) => r.bugs },
          {
            label: 'Went live',
            wide: true,
            cell: (r) => (r.releasedAt ? ago(r.releasedAt) : 'Not yet'),
          },
          { label: 'State', end: true, cell: (r) => <Status kind="release" value={r.status} /> },
        ]}
      />
      {write && (
        <ReleaseForm
          onClose={() => setWrite(false)}
          onDone={(r) => router.push(`/engineering/releases/${r.id}`)}
        />
      )}
    </>
  );
}
