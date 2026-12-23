'use client';

import { type AdminStaffRow, STAFF_ROLES } from '@xatu/shared';
import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { ListView } from '@/components/list-view';
import { RoleTable } from '@/components/role-table';
import { useMe } from '@/components/staff-context';
import { useFilters } from '@/components/ui/filters';
import { Avatar, Badge, Card, Notice, PageHeader, Tabs, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { ago, day } from '@/lib/client/format';
import { ROLE_NAMES } from '@/lib/client/labels';

export default function Staff() {
  const me = useMe();
  const { values: f, set } = useFilters(['role']);
  const list = useList<AdminStaffRow>('staff');
  const items = list.items.filter((s) => !f.role || s.role === f.role);
  return (
    <>
      <PageHeader
        title="Admin management"
        lead="Who can sign in here, and what each role may do."
      />
      <div className="stack loose">
        <Notice>
          Roles are given and taken away with the staff command-line tool on the server, not in the
          browser. That way a stolen console session can’t create a new admin. Every change is in
          the audit log.
        </Notice>
        <div>
          <Tabs
            label="Role"
            value={f.role}
            onChange={(role) => set({ role })}
            tabs={[
              { value: '', label: 'Everyone', n: list.items.length },
              ...STAFF_ROLES.map((r) => ({
                value: r as string,
                label: ROLE_NAMES[r],
                n: list.items.filter((s) => s.role === r).length,
              })),
            ]}
          />
          <ListView
            {...list}
            items={items}
            caption="Staff"
            rowKey={(s) => s.id}
            empty="Nobody has this role"
            emptyIcon={ShieldCheck}
            columns={[
              {
                label: 'Person',
                cell: (s) => (
                  <Who
                    photo={<Avatar name={s.name ?? '?'} />}
                    title={
                      <>
                        {s.name ?? 'No name yet'}
                        {s.userId === me?.userId && ' (you)'}
                      </>
                    }
                    sub={s.phone}
                  />
                ),
              },
              { label: 'Role', cell: (s) => ROLE_NAMES[s.role] },
              {
                label: 'Authenticator',
                cell: (s) =>
                  s.authenticator ? (
                    <Badge tone="good">Set up</Badge>
                  ) : (
                    <Badge tone="warn">Not yet</Badge>
                  ),
              },
              { label: 'Last active', cell: (s) => (s.lastSeenAt ? ago(s.lastSeenAt) : 'Never') },
              {
                label: 'Added',
                wide: true,
                cell: (s) => (
                  <>
                    {day(s.createdAt)}
                    {s.grantedByName && <div className="muted small">by {s.grantedByName}</div>}
                  </>
                ),
              },
              {
                label: 'Access',
                cell: (s) =>
                  s.active ? <Badge tone="good">Active</Badge> : <Badge>Removed</Badge>,
              },
              {
                label: '',
                end: true,
                cell: (s) => (
                  <Link className="btn sm" href={`/audit?actorId=${s.userId}`}>
                    What they did
                  </Link>
                ),
              },
            ]}
          />
        </div>
        <Card title="What each role may do" flush>
          <RoleTable />
        </Card>
      </div>
    </>
  );
}
