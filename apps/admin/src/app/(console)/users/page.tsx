'use client';

import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

interface UserRow {
  id: string;
  phone: string;
  name: string | null;
  status: string;
  roles: string[];
  createdAt: string;
  deletedAt: string | null;
  staffMember: { role: string; active: boolean } | null;
}

export default function Users() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const list = useList<UserRow>(`users${search ? `?q=${encodeURIComponent(search)}` : ''}`);
  return (
    <>
      <h1>Users</h1>
      <form
        className="row card"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <label>
          Phone or name
          <input value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="primary">Search</button>
      </form>
      <ListView
        {...list}
        rowKey={(u) => u.id}
        empty="No users match."
        columns={[
          { label: 'Phone', cell: (u) => u.phone },
          { label: 'Name', cell: (u) => u.name ?? '—' },
          {
            label: 'Status',
            cell: (u) => <span className="badge">{u.deletedAt ? 'deleted' : u.status}</span>,
          },
          {
            label: 'Roles',
            cell: (u) =>
              [...u.roles, u.staffMember ? `staff: ${u.staffMember.role}` : null]
                .filter(Boolean)
                .join(', '),
          },
          { label: 'Joined', cell: (u) => when(u.createdAt) },
        ]}
      />
    </>
  );
}
