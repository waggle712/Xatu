'use client';

import type { AdminUserRow } from '@xatu/shared';
import { UserRound } from 'lucide-react';
import { useCallback } from 'react';
import { ListView } from '@/components/list-view';
import { SearchField, SelectField, useFilters, withQuery } from '@/components/ui/filters';
import { Avatar, Badge, PageHeader, Status, Tabs, Thumb, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { count, day, money } from '@/lib/client/format';
import { ROLE_NAMES } from '@/lib/client/labels';

const SHOW = [
  { value: '', label: 'Everyone' },
  { value: 'customers', label: 'Customers' },
  { value: 'makers', label: 'Makers' },
  { value: 'staff', label: 'Staff' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'deleted', label: 'Deleted' },
] as const;

export default function Customers() {
  const { values: f, set } = useFilters(['q', 'show', 'sort']);
  const list = useList<AdminUserRow>(withQuery('users', f));
  const search = useCallback((q: string) => set({ q }), [set]);
  return (
    <>
      <PageHeader
        title="Customers"
        lead="Everyone with an account. Opening a person’s page is written to the audit log."
      />
      <Tabs
        label="Show"
        value={f.show as (typeof SHOW)[number]['value']}
        tabs={SHOW}
        onChange={(show) => set({ show })}
      />
      <div className="toolbar">
        <SearchField
          label="Search"
          placeholder="Name or phone number"
          value={f.q}
          onChange={search}
        />
        <SelectField
          label="Sort"
          value={f.sort}
          onChange={(sort) => set({ sort })}
          options={[
            ['', 'Newest first'],
            ['oldest', 'Oldest first'],
          ]}
        />
      </div>
      <ListView
        {...list}
        caption="Customers"
        rowKey={(u) => u.id}
        empty="No one matches"
        emptyIcon={UserRound}
        emptyNote={
          f.q ? 'Try part of the name, or the last digits of the phone number.' : undefined
        }
        columns={[
          {
            label: 'Person',
            cell: (u) => (
              <Who
                photo={u.name ? <Avatar name={u.name} /> : <Thumb src={null} icon={UserRound} />}
                href={`/users/${u.id}`}
                title={u.name ?? 'No name yet'}
                sub={u.phone}
              />
            ),
          },
          {
            label: 'Type',
            wide: true,
            cell: (u) =>
              u.staffMember?.active ? (
                <Badge tone="info">Staff, {ROLE_NAMES[u.staffMember.role as 'ops']}</Badge>
              ) : u.shop ? (
                <Badge tone="good">Maker</Badge>
              ) : (
                <Badge>Customer</Badge>
              ),
          },
          { label: 'Joined', cell: (u) => day(u.createdAt) },
          { label: 'Paid orders', end: true, cell: (u) => count(u.orderCount) },
          { label: 'Spent', end: true, cell: (u) => money(u.spentPaise) },
          {
            label: 'Status',
            cell: (u) =>
              u.deletedAt ? <Badge>Deleted</Badge> : <Status kind="user" value={u.status} />,
          },
        ]}
      />
    </>
  );
}
