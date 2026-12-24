'use client';

import { Building2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useOrg } from '@/components/people/bits';
import { DepartmentForm } from '@/components/people/department-form';
import { useMay } from '@/components/staff-context';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeader,
} from '@/components/ui/primitives';
import { plural } from '@/lib/client/format';

export default function Departments() {
  const { data, error, reload } = useOrg();
  const may = useMay()('POST /admin/people/departments');
  const [adding, setAdding] = useState(false);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const shown = data.departments.filter((d) => d.active || may);
  return (
    <>
      <PageHeader
        title="Departments"
        lead="Each has its own page with its people and its work."
        actions={
          may && (
            <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
              Add department
            </Button>
          )
        }
      />
      {shown.length === 0 ? (
        <Card>
          <Empty icon={Building2} title="No departments yet">
            Add the first one to group people and work.
          </Empty>
        </Card>
      ) : (
        <div className="grid cols-3">
          {shown.map((d) => (
            <article key={d.id} className="card pad tile-link">
              <div className="row tight">
                <h2>
                  <Link className="row-link" href={`/people/departments/${d.id}`}>
                    {d.name}
                  </Link>
                </h2>
                {!d.active && <Badge>Closed</Badge>}
                {d.membersOnly && <Badge tone="info">Tasks for members only</Badge>}
              </div>
              {d.about && <p className="small">{d.about}</p>}
              <p className="muted small">
                {plural(d.people, 'person', 'people')},{' '}
                {d.headName ? `led by ${d.headName}` : 'no head chosen yet'}
              </p>
            </article>
          ))}
        </div>
      )}
      {adding && <DepartmentForm org={data} onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}
