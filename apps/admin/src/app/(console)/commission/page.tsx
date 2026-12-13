'use client';

import { useCallback, useEffect, useState } from 'react';
import { MAX_COMMISSION_BPS } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { useMay, useMe } from '@/components/staff-context';
import { apiGet, when } from '@/lib/client/api';

interface Rule {
  id: string;
  name: string;
  categoryId: string | null;
  rateBps: number;
  validFrom: string;
  validTo: string | null;
}
interface Proposal {
  id: string;
  name: string;
  categoryId: string | null;
  rateBps: number;
  validFrom: string;
  reason: string;
  status: string;
  proposedById: string;
  decisionReason: string | null;
  createdAt: string;
}
interface Category {
  id: string;
  nameEn: string;
}

const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;

export default function Commission() {
  const may = useMay();
  const me = useMe();
  const [data, setData] = useState<{ rules: Rule[]; proposals: Proposal[] } | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', categoryId: '', rate: '', start: '' });

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await apiGet('commission'));
      const res = await fetch('/api/categories');
      if (res.ok) setCategories((await res.json()) as Category[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const catName = (id: string | null) =>
    id ? (categories.find((c) => c.id === id)?.nameEn ?? id.slice(0, 8)) : 'Default (all others)';

  if (error) {
    return (
      <div role="alert">
        <p className="error">{error}</p>
        <button onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  if (!data) return <p className="muted">Loading…</p>;
  const pending = data.proposals.filter((p) => p.status === 'pending');

  return (
    <>
      <h1>Commission</h1>
      <p className="muted">
        Every change is proposed by one admin and approved by a different admin.
      </p>

      <h2>Waiting for approval</h2>
      {pending.length === 0 ? (
        <p className="muted">Nothing waiting.</p>
      ) : (
        pending.map((p) => (
          <div key={p.id} className="card stack">
            <p>
              <strong>{p.name}</strong>: {pct(p.rateBps)} for {catName(p.categoryId)} from{' '}
              {when(p.validFrom)}
              <br />
              <span className="muted">Why: {p.reason}</span>
            </p>
            {may('POST /admin/commission/proposals/:id/approve') &&
              (p.proposedById === me?.userId ? (
                <p className="muted">You proposed this; another admin must approve it.</p>
              ) : (
                <ActionForm
                  label="Approve"
                  path={`commission/proposals/${p.id}/approve`}
                  body={(reason) => ({ reason })}
                  onDone={() => void load()}
                />
              ))}
            {may('POST /admin/commission/proposals/:id/reject') && (
              <ActionForm
                label="Reject"
                danger
                path={`commission/proposals/${p.id}/reject`}
                body={(reason) => ({ reason })}
                onDone={() => void load()}
              />
            )}
          </div>
        ))
      )}

      {may('POST /admin/commission/proposals') && (
        <>
          <h2>Propose a change</h2>
          <div className="card">
            <ActionForm
              label="Propose"
              path="commission/proposals"
              body={(reason) => {
                const bps = Math.round(Number(form.rate) * 100);
                if (!form.name.trim()) return 'Give the rule a name.';
                if (!Number.isFinite(bps) || bps < 0 || bps > MAX_COMMISSION_BPS)
                  return `Rate must be 0–${MAX_COMMISSION_BPS / 100}%.`;
                const start = form.start ? new Date(form.start) : new Date();
                return {
                  name: form.name.trim(),
                  categoryId: form.categoryId || null,
                  rateBps: bps,
                  validFrom: start.toISOString(),
                  reason,
                };
              }}
              onDone={() => {
                setForm({ name: '', categoryId: '', rate: '', start: '' });
                void load();
              }}
            >
              <label>
                Name
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                Category
                <select
                  value={form.categoryId}
                  onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                >
                  <option value="">Default (all others)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Rate (%)
                <input
                  inputMode="decimal"
                  value={form.rate}
                  onChange={(e) => setForm({ ...form, rate: e.target.value })}
                />
              </label>
              <label>
                Starts (empty = when approved)
                <input
                  type="datetime-local"
                  value={form.start}
                  onChange={(e) => setForm({ ...form, start: e.target.value })}
                />
              </label>
            </ActionForm>
          </div>
        </>
      )}

      <h2>Rules</h2>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Category</th>
              <th scope="col">Rate</th>
              <th scope="col">From</th>
              <th scope="col">Until</th>
            </tr>
          </thead>
          <tbody>
            {data.rules.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td>{catName(r.categoryId)}</td>
                <td>{pct(r.rateBps)}</td>
                <td>{when(r.validFrom)}</td>
                <td>{r.validTo ? when(r.validTo) : 'open'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
