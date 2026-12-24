'use client';

import { type ReportKind, REPORTS, type ReportView, todayIst } from '@xatu/shared';
import { ChartColumn, Download } from 'lucide-react';
import { ListView } from '@/components/list-view';
import { useOrg } from '@/components/people/bits';
import { useMe } from '@/components/staff-context';
import { BarList } from '@/components/ui/charts';
import { DateField, SelectField, useFilters, withQuery } from '@/components/ui/filters';
import { Card, PageHeader, Tabs } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, count } from '@/lib/client/format';

const kinds = Object.keys(REPORTS) as ReportKind[];
type Row = ReportView['rows'][number];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const show = (v: Row[string] | undefined) =>
  v === null || v === undefined || v === ''
    ? '—'
    : typeof v === 'number'
      ? count(v)
      : DAY.test(v)
        ? calendarDay(v, true)
        : v;

export default function Reports() {
  const me = useMe();
  const { data: org } = useOrg();
  const { values: f, set } = useFilters(['kind', 'from', 'to', 'departmentId']);
  const kind = (kinds.includes(f.kind as ReportKind) ? f.kind : 'headcount') as ReportKind;
  const to = f.to || todayIst();
  const from = f.from || `${to.slice(0, 7)}-01`;
  const grants = me?.grants.filter((g) => g.permission === 'people.reports.view') ?? [];
  const all = me?.role === 'super_admin' || grants.some((g) => g.departmentId === null);
  const query = { from, to, departmentId: f.departmentId };
  const { data, error, reload } = useData<ReportView>(
    from <= to ? withQuery(`people/reports/${kind}`, query) : null,
    { live: false },
  );
  const chart = data?.chart;
  const first = data?.columns.find((c) => !c.number);
  const bars = chart
    ? (data?.rows ?? [])
        .map((r, i) => ({
          key: String(i),
          name: first ? show(r[first.key]) : String(i + 1),
          value: Math.max(0, Number(r[chart.column] ?? 0)),
          text: show(r[chart.column]),
        }))
        .filter((b) => b.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 12)
    : [];
  return (
    <>
      <PageHeader
        title="HR reports"
        lead="Counted from the real records at this moment. Every download is in the audit log."
        actions={
          data &&
          data.rows.length > 0 && (
            <a
              className="btn"
              href={`/api/admin/${withQuery(`people/reports/${kind}/csv`, query)}`}
              download={`${kind}-${from}-to-${to}.csv`}
            >
              <Download size={17} aria-hidden /> Download as a table
            </a>
          )
        }
      />
      <Tabs
        label="Report"
        value={kind}
        onChange={(k) => set({ kind: k })}
        tabs={kinds.map((k) => ({ value: k, label: REPORTS[k] }))}
      />
      <div className="toolbar">
        <DateField label="From" value={from} max={to} onChange={(v) => set({ from: v })} />
        <DateField
          label="To"
          value={to}
          min={from}
          max={todayIst()}
          onChange={(v) => set({ to: v })}
        />
        <SelectField
          label="Department"
          value={f.departmentId}
          onChange={(departmentId) => set({ departmentId })}
          options={[
            ['', all ? 'All departments' : 'All of yours'],
            ...(org?.departments
              .filter((d) => all || grants.some((g) => g.departmentId === d.id))
              .map((d) => [d.id, d.name] as const) ?? []),
          ]}
        />
      </div>
      <div className="stack loose">
        {chart && bars.length > 1 && (
          <Card title={chart.label} note={bars.length === 12 ? 'The 12 highest' : undefined}>
            <BarList rows={bars} />
          </Card>
        )}
        <ListView<Row>
          items={data?.rows ?? []}
          state={error ? 'error' : data ? 'ready' : 'loading'}
          error={error}
          reload={reload}
          more={null}
          caption={REPORTS[kind]}
          rowKey={(r) => JSON.stringify(r)}
          empty="Nothing in this time"
          emptyIcon={ChartColumn}
          emptyNote="Choose other days or another department."
          columns={(data?.columns ?? []).map((c) => ({
            label: c.label,
            end: !!c.number,
            cell: (r) => show(r[c.key]),
          }))}
        />
      </div>
    </>
  );
}
