'use client';

import {
  FESTIVAL_BANNERS,
  type FestivalMetrics,
  type FestivalView,
  type FlagAdminView,
} from '@xatu/shared';
import { CalendarHeart, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { Badge, Button, ErrorState, Notice, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, count, plural } from '@/lib/client/format';
import { words } from '@/lib/client/labels';

type Banner = (typeof FESTIVAL_BANNERS)[number];
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Festival Pre-order Calendar (prompt 27): set up festivals and see how pre-orders went. */
export default function Festivals() {
  const may = useMay();
  const list = useData<FestivalView[]>('festivals');
  const metrics = useData<FestivalMetrics>('festivals/metrics');
  const flags = useData<{ items: FlagAdminView[] }>(may('GET /admin/flags') ? 'flags' : null);
  const [adding, setAdding] = useState(false);
  const bySlug = new Map(metrics.data?.festivals.map((f) => [f.slug, f]) ?? []);
  const off = flags.data?.items.find((f) => f.key === 'festival_preorders')?.enabled === false;
  const now = today();
  const add = may('POST /admin/festivals') && (
    <Button variant="primary" icon={Plus} onClick={() => setAdding(true)}>
      Add a festival
    </Button>
  );
  return (
    <>
      <PageHeader
        title="Festivals"
        lead="Makers offer pre-orders for these. Buyers pay in full and pick up on the day the maker chose."
        actions={add}
      />
      <div className="stack loose">
        {off && (
          <Notice tone="warn">
            Festival pre-orders are off, so buyers don’t see these yet.{' '}
            <Link href="/flags">Open the features</Link>
          </Notice>
        )}
        {metrics.error && (
          <div className="card">
            <ErrorState message={metrics.error} retry={metrics.reload} />
          </div>
        )}
        <ListView
          items={list.data ?? []}
          state={list.error ? 'error' : list.data ? 'ready' : 'loading'}
          error={list.error}
          reload={list.reload}
          more={null}
          caption="Festivals"
          rowKey={(f) => f.id}
          empty="No festivals yet"
          emptyIcon={CalendarHeart}
          emptyNote="Add the next one, for example Pongal."
          columns={[
            {
              label: 'Festival',
              cell: (f) => (
                <>
                  <span className="strong">{f.nameEn}</span>
                  <div className="muted small" lang="ta">
                    {f.nameTa}
                  </div>
                </>
              ),
            },
            { label: 'City', wide: true, cell: (f) => f.city },
            {
              label: 'Dates',
              cell: (f) => (
                <>
                  {f.startsOn === f.endsOn
                    ? calendarDay(f.startsOn)
                    : `${calendarDay(f.startsOn)} to ${calendarDay(f.endsOn)}`}
                  <div className="muted small">Orders from {calendarDay(f.preordersOpenOn)}</div>
                </>
              ),
            },
            { label: 'Makers offering', end: true, cell: (f) => count(f.openWindows) },
            {
              label: 'Pre-orders',
              end: true,
              cell: (f) => {
                const m = bySlug.get(f.slug);
                if (!m) return '—';
                return (
                  <>
                    {count(m.preorders)}
                    <div className="muted small">{plural(m.units, 'piece')}</div>
                  </>
                );
              },
            },
            {
              label: 'On time',
              end: true,
              wide: true,
              cell: (f) => {
                const m = bySlug.get(f.slug);
                return m && m.fulfilled > 0 ? `${Math.round(m.onTimeRate * 100)}%` : '—';
              },
            },
            {
              label: 'State',
              cell: (f) =>
                f.endsOn < now ? (
                  <Badge>Over</Badge>
                ) : f.preordersOpenOn <= now ? (
                  <Badge tone="good">Taking orders</Badge>
                ) : (
                  <Badge tone="info">Coming</Badge>
                ),
            },
          ]}
        />
      </div>
      {adding && (
        <AddFestival
          onClose={() => setAdding(false)}
          onDone={() => {
            list.reload();
            metrics.reload();
          }}
        />
      )}
    </>
  );
}

function AddFestival(props: { onClose: () => void; onDone: () => void }) {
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
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value });
  const date = (k: 'preordersOpenOn' | 'startsOn' | 'endsOn', label: string) => (
    <label className="field">
      {label}
      <input className="input" type="date" value={form[k]} onChange={set(k)} />
    </label>
  );
  return (
    <ConfirmAction<FestivalView>
      title="Add a festival"
      label="Add festival"
      path="festivals"
      body={(reason) => {
        if (
          !form.slug ||
          !form.nameEn ||
          !form.nameTa ||
          !form.city ||
          !form.startsOn ||
          !form.endsOn
        )
          return 'Fill in every field.';
        if (!/^[a-z0-9-]{3,60}$/.test(form.slug))
          return 'The short name can only have small letters, numbers and hyphens.';
        if (form.endsOn < form.startsOn) return 'The festival ends before it starts.';
        return {
          ...form,
          preordersOpenOn: form.preordersOpenOn || form.startsOn,
          active: true,
          reason,
        };
      }}
      done={(f) => `${f.nameEn} added`}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="grid cols-2">
        <label className="field">
          Name in English
          <input className="input" value={form.nameEn} onChange={set('nameEn')} />
        </label>
        <label className="field">
          Name in Tamil
          <input className="input" lang="ta" value={form.nameTa} onChange={set('nameTa')} />
        </label>
        <label className="field">
          City
          <input className="input" value={form.city} onChange={set('city')} />
        </label>
        <label className="field">
          Picture
          <select className="input" value={form.banner} onChange={set('banner')}>
            {FESTIVAL_BANNERS.map((b) => (
              <option key={b} value={b}>
                {words(b)}
              </option>
            ))}
          </select>
        </label>
        {date('startsOn', 'Starts')}
        {date('endsOn', 'Ends')}
        {date('preordersOpenOn', 'Pre-orders open')}
        <label className="field">
          Short name for links
          <input
            className="input"
            placeholder="pongal-2027-trichy"
            value={form.slug}
            onChange={set('slug')}
          />
        </label>
      </div>
    </ConfirmAction>
  );
}
