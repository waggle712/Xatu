'use client';

import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';

interface Entry {
  id: string;
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  createdAt: string;
}

export default function Audit() {
  const [form, setForm] = useState({ actorId: '', action: '', targetId: '', from: '', to: '' });
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useList<Entry>(`audit${query ? `?${query}` : ''}`);

  function search(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams();
    if (form.actorId.trim()) p.set('actorId', form.actorId.trim());
    if (form.action.trim()) p.set('action', form.action.trim());
    if (form.targetId.trim()) p.set('targetId', form.targetId.trim());
    if (form.from) p.set('from', new Date(form.from).toISOString());
    if (form.to) p.set('to', new Date(form.to).toISOString());
    setQuery(p.toString());
  }

  return (
    <>
      <h1>Audit log</h1>
      <form className="row card" onSubmit={search}>
        <label>
          Staff user id
          <input
            value={form.actorId}
            onChange={(e) => setForm({ ...form, actorId: e.target.value })}
          />
        </label>
        <label>
          Action starts with
          <input
            placeholder="seller."
            value={form.action}
            onChange={(e) => setForm({ ...form, action: e.target.value })}
          />
        </label>
        <label>
          Target id
          <input
            value={form.targetId}
            onChange={(e) => setForm({ ...form, targetId: e.target.value })}
          />
        </label>
        <label>
          From
          <input
            type="datetime-local"
            value={form.from}
            onChange={(e) => setForm({ ...form, from: e.target.value })}
          />
        </label>
        <label>
          To
          <input
            type="datetime-local"
            value={form.to}
            onChange={(e) => setForm({ ...form, to: e.target.value })}
          />
        </label>
        <button className="primary">Search</button>
      </form>
      <ListView
        {...list}
        rowKey={(a) => a.id}
        empty="No entries match."
        columns={[
          { label: 'When', cell: (a) => when(a.createdAt) },
          { label: 'Action', cell: (a) => <code>{a.action}</code> },
          {
            label: 'Target',
            cell: (a) => (
              <>
                {a.targetType}
                <br />
                <code className="muted">{a.targetId}</code>
              </>
            ),
          },
          { label: 'Staff', cell: (a) => <code>{a.adminId.slice(0, 8)}</code> },
          { label: 'Reason', cell: (a) => a.reason ?? '—' },
          {
            label: '',
            cell: (a) => (
              <button onClick={() => setOpen(open === a.id ? null : a.id)}>
                {open === a.id ? 'Hide' : 'Before / after'}
              </button>
            ),
          },
        ]}
        expanded={(a) =>
          open === a.id ? (
            <div className="row">
              <div>
                <strong>Before</strong>
                <pre>
                  <code>{JSON.stringify(a.before, null, 2)}</code>
                </pre>
              </div>
              <div>
                <strong>After</strong>
                <pre>
                  <code>{JSON.stringify(a.after, null, 2)}</code>
                </pre>
              </div>
            </div>
          ) : null
        }
      />
    </>
  );
}
