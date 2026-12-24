'use client';

import type { EmployeeRow } from '@xatu/shared';
import { ContactRound, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { FounderBadge, Person, useOrg } from '@/components/people/bits';
import { EmployeeForm } from '@/components/people/employee-forms';
import { useMay, useMe } from '@/components/staff-context';
import { SearchField, SelectField, useFilters, withQuery } from '@/components/ui/filters';
import { Button, PageHeader, Status, Tabs } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { calendarDay } from '@/lib/client/format';
import { EMPLOYMENT } from '@/lib/client/labels';
import { holds } from '@xatu/shared';

export default function Employees() {
  const may = useMay();
  const me = useMe();
  const router = useRouter();
  const { values: f, set, any } = useFilters(['q', 'departmentId', 'show']);
  const list = useList<EmployeeRow>(withQuery('people/employees', f));
  const { data: org } = useOrg();
  const [adding, setAdding] = useState(false);
  const records = !!me && holds(me, 'people.records.view');
  return (
    <>
      <PageHeader
        title="Employee directory"
        lead="Everyone who works here. Contact details show only to those who need them."
        actions={
          may('POST /admin/people/employees') && (
            <Button
              variant="primary"
              icon={UserPlus}
              disabled={!org}
              onClick={() => setAdding(true)}
            >
              Add employee
            </Button>
          )
        }
      />
      {records && (
        <Tabs
          label="Show"
          value={f.show}
          onChange={(show) => set({ show })}
          tabs={[
            { value: '', label: 'Working here' },
            { value: 'left', label: 'Left' },
          ]}
        />
      )}
      <div className="toolbar">
        <SearchField
          label="Search"
          placeholder="Name or employee number"
          value={f.q}
          onChange={(q) => set({ q })}
        />
        <SelectField
          label="Department"
          value={f.departmentId}
          onChange={(departmentId) => set({ departmentId })}
          options={[
            ['', 'All departments'],
            ...(org?.departments.map((d) => [d.id, d.name] as const) ?? []),
          ]}
        />
      </div>
      <ListView
        {...list}
        caption="Employees"
        rowKey={(e) => e.id}
        empty={any ? 'Nobody matches this' : 'Nobody is in the team yet'}
        emptyIcon={ContactRound}
        emptyNote={any ? 'Try part of the name, or another department.' : 'Add the first employee.'}
        columns={[
          {
            label: 'Person',
            cell: (e) => <Person person={e} sub={e.code} />,
          },
          {
            label: 'Designation',
            cell: (e) => (
              <>
                {e.designation?.name ?? <span className="muted">Not decided yet</span>}{' '}
                <FounderBadge status={e.founderStatus} />
              </>
            ),
          },
          {
            label: 'Department',
            cell: (e) => (
              <>
                {e.department?.name ?? <span className="muted">None yet</span>}
                {e.extraDepartments.length > 0 && (
                  <div className="muted small">
                    also {e.extraDepartments.map((d) => d.name).join(', ')}
                  </div>
                )}
              </>
            ),
          },
          { label: 'Reports to', wide: true, cell: (e) => e.managerName ?? '—' },
          ...(records
            ? [
                {
                  label: 'Joined',
                  wide: true,
                  cell: (e: EmployeeRow) =>
                    e.private?.joiningDate ? (
                      <>
                        {calendarDay(e.private.joiningDate, true)}
                        <div className="muted small">
                          {e.private.employmentType && EMPLOYMENT[e.private.employmentType]}
                        </div>
                      </>
                    ) : (
                      '—'
                    ),
                },
                {
                  label: 'Status',
                  cell: (e: EmployeeRow) =>
                    e.private ? <Status kind="employee" value={e.private.status} /> : '—',
                },
              ]
            : []),
        ]}
      />
      {adding && org && (
        <EmployeeForm
          org={org}
          onClose={() => setAdding(false)}
          onDone={(r) => router.push(`/people/employees/${r.id}`)}
        />
      )}
    </>
  );
}
