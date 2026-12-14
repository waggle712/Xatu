'use client';

import { useCallback, useEffect, useState } from 'react';
import { FESTIVAL_BANNERS, type FestivalMetrics, type FestivalView } from '@xatu/shared';
import { ActionForm } from '@/components/action-form';
import { apiGet } from '@/lib/client/api';

type Banner = (typeof FESTIVAL_BANNERS)[number];

/** Festival Pre-order Calendar (prompt 27): set up festivals and see how pre-orders went. */
export default function Festivals() {
  const [list, setList] = useState<FestivalView[] | null>(null);
  const [metrics, setMetrics] = useState<FestivalMetrics | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    slug: '',
    nameEn: '',
    nameTa: '',
    city: 'Trichy',
    banner: 'pongal' as Banner,
    preordersOpenOn: '',
    startsOn: '',
    endsOn: '',
  });

  const load = useCallback(() => {
    setError('');
    Promise.all([apiGet<FestivalView[]>('festivals'), apiGet<FestivalMetrics>('festivals/metrics')])
      .then(([l, m]) => {
        setList(l);
        setMetrics(m);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);
  useEffect(load, [load]);

  const byslug = new Map(metrics?.festivals.map((f) => [f.slug, f]) ?? []);
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <h1>Festivals</h1>
      <p className="muted">
        Makers open pre-order windows for these. Buyers pay in full at checkout and pick up on the
        maker&apos;s chosen day. Turn on &quot;festival_preorders&quot; under Features to show them.
      </p>
      {error && <p role="alert">{error}</p>}
      <section className="card stack">
        <h2>Pre-orders by festival</h2>
        {!list ? (
          <p className="muted">Loading…</p>
        ) : list.length === 0 ? (
          <p className="muted">No festivals yet. Add Pongal first.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Festival</th>
                <th>City</th>
                <th>Dates</th>
                <th>Open windows</th>
                <th>Pre-orders (units)</th>
                <th>On time</th>
              </tr>
            </thead>
            <tbody>
              {list.map((f) => {
                const m = byslug.get(f.slug);
                return (
                  <tr key={f.id}>
                    <td>
                      {f.nameEn} <span className="muted">{f.nameTa}</span>
                    </td>
                    <td>{f.city}</td>
                    <td>
                      {f.startsOn} to {f.endsOn}
                      <br />
                      <span className="muted">pre-orders from {f.preordersOpenOn}</span>
                    </td>
                    <td>{f.openWindows}</td>
                    <td>
                      {m?.preorders ?? 0} ({m?.units ?? 0})
                    </td>
                    <td>
                      {m && m.fulfilled > 0
                        ? `${Math.round(m.onTimeRate * 100)}% (${m.onTime} on time)`
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <section className="card stack">
        <h2>Add a festival</h2>
        <ActionForm<FestivalView>
          label="Add festival"
          path="festivals"
          body={(reason) =>
            !form.slug || !form.nameEn || !form.nameTa || !form.startsOn || !form.endsOn
              ? 'Fill in every field.'
              : {
                  ...form,
                  preordersOpenOn: form.preordersOpenOn || form.startsOn,
                  active: true,
                  reason,
                }
          }
          onDone={load}
        >
          <label>
            Short name for links (lowercase, e.g. pongal-2027-trichy)
            <input value={form.slug} onChange={set('slug')} pattern="[a-z0-9-]{3,60}" required />
          </label>
          <label>
            Name (English)
            <input value={form.nameEn} onChange={set('nameEn')} required />
          </label>
          <label>
            Name (Tamil)
            <input value={form.nameTa} onChange={set('nameTa')} required lang="ta" />
          </label>
          <label>
            City
            <input value={form.city} onChange={set('city')} required />
          </label>
          <label>
            Banner
            <select value={form.banner} onChange={set('banner')}>
              {FESTIVAL_BANNERS.map((b) => (
                <option key={b} value={b}>
                  {b.replace('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            Pre-orders open on
            <input type="date" value={form.preordersOpenOn} onChange={set('preordersOpenOn')} />
          </label>
          <label>
            Festival starts
            <input type="date" value={form.startsOn} onChange={set('startsOn')} required />
          </label>
          <label>
            Festival ends
            <input type="date" value={form.endsOn} onChange={set('endsOn')} required />
          </label>
        </ActionForm>
      </section>
    </>
  );
}
