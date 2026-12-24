'use client';

import type {
  AdminReconciliationIssue,
  AdminReconciliationItem,
  AdminReconciliationSummary,
} from '@xatu/shared';
import { CircleCheck, FileSearch, HandCoins } from 'lucide-react';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField, useFilters, withQuery } from '@/components/ui/filters';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Kpi,
  Loading,
  Notice,
  PageHeader,
  Tabs,
} from '@/components/ui/primitives';
import { useData, useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { calendarDay, count, money, plural } from '@/lib/client/format';
import { RECON_KIND, RECON_TYPE, words } from '@/lib/client/labels';

type View = '' | 'resolved' | 'lines';

/** The figures a check wrote down, one per line. Amounts are in paise, as recorded. */
function Details({ value }: { value: unknown }) {
  if (value === null || typeof value !== 'object')
    return <>{value === null ? '—' : String(value)}</>;
  return (
    <>
      {Object.entries(value).map(([k, v]) => (
        <div key={k} className="small">
          <span className="muted">
            {words(
              k
                .replace(/Paise$/, '')
                .replace(/([A-Z])/g, ' $1')
                .toLowerCase(),
            )}
            :
          </span>{' '}
          {/paise$/i.test(k) && Number.isFinite(Number(v))
            ? money(Number(v))
            : typeof v === 'string'
              ? v
              : JSON.stringify(v)}
        </div>
      ))}
    </>
  );
}

export default function Reconciliation() {
  const { values: f, set } = useFilters(['view', 'type']);
  const view = f.view as View;
  const { data: s, error, reload } = useData<AdminReconciliationSummary>('reconciliation/summary');
  const open = s?.openByKind.reduce((a, k) => a + k.count, 0) ?? 0;
  const last = s?.runs[0];
  return (
    <>
      <PageHeader
        title="Reconciliation"
        lead="Every night our payments and refunds are compared with Razorpay’s settlement report, and the ledger is checked."
      />
      {error ? (
        <div className="card">
          <ErrorState message={error} retry={reload} />
        </div>
      ) : !s ? (
        <div className="card">
          <Loading rows={3} />
        </div>
      ) : (
        <div className="stack loose">
          <div className="kpis">
            <Kpi
              icon={HandCoins}
              label="Doesn’t match"
              value={count(open)}
              note={open ? 'A person must check these' : 'Everything matches'}
              alert={open > 0}
            />
            <Kpi label="Solved" value={count(s.resolved)} />
            <Kpi
              label="Last check"
              value={last ? calendarDay(last.day) : 'None yet'}
              note={
                last
                  ? last.finishedAt
                    ? `${plural(last.items, 'line')}, ${plural(last.issues, 'problem')}`
                    : 'It did not finish'
                  : 'Runs every night once payments start'
              }
              alert={!!last && !last.finishedAt}
            />
          </div>
          {s.openByKind.map((k) => (
            <Notice key={k.kind} tone="warn">
              <strong>
                {RECON_KIND[k.kind]?.name ?? words(k.kind)}: {k.count}.
              </strong>{' '}
              {RECON_KIND[k.kind]?.todo}
            </Notice>
          ))}
          <div>
            <Tabs<View>
              label="Show"
              value={view}
              onChange={(v) => set({ view: v, type: '' })}
              tabs={[
                { value: '', label: 'Doesn’t match', n: open },
                { value: 'resolved', label: 'Solved', n: s.resolved },
                { value: 'lines', label: 'Razorpay’s report' },
              ]}
            />
            {view === 'lines' ? (
              <Lines type={f.type} onType={(type) => set({ type })} />
            ) : (
              <Issues key={view} resolved={view === 'resolved'} onSolved={reload} />
            )}
          </div>
          {s.runs.length > 0 && (
            <Card title="Nightly checks" note="The latest 14" flush>
              <ul className="mini-list">
                {s.runs.map((r) => (
                  <li key={r.day}>
                    <div>
                      <div className="strong">{calendarDay(r.day, true)}</div>
                      <div className="muted small">
                        {plural(r.items, 'line')} compared
                        {r.finishedAt && `, finished ${when(r.finishedAt)}`}
                      </div>
                    </div>
                    {!r.finishedAt ? (
                      <Badge tone="bad">Did not finish</Badge>
                    ) : r.issues ? (
                      <Badge tone="warn">{plural(r.issues, 'problem')}</Badge>
                    ) : (
                      <Badge tone="good">All matched</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function Issues({ resolved, onSolved }: { resolved: boolean; onSolved: () => void }) {
  const { refresh } = useCounts();
  const maySolve = useMay()('POST /admin/reconciliation/:id/resolve') && !resolved;
  const [solving, setSolving] = useState<AdminReconciliationIssue | null>(null);
  const list = useList<AdminReconciliationIssue>(
    withQuery('reconciliation', { state: resolved ? 'resolved' : '' }),
  );
  const name = (i: AdminReconciliationIssue) => RECON_KIND[i.kind]?.name ?? words(i.kind);
  return (
    <>
      <ListView
        {...list}
        caption="Problems"
        rowKey={(i) => i.id}
        empty={resolved ? 'Nothing was solved yet' : 'No open problems. Everything matches.'}
        emptyIcon={CircleCheck}
        columns={[
          { label: 'Problem', cell: (i) => <span className="strong">{name(i)}</span> },
          { label: 'Payment or refund', cell: (i) => <code>{i.entityId}</code> },
          { label: 'Details', cell: (i) => <Details value={i.details} /> },
          { label: 'Found', cell: (i) => when(i.createdAt) },
          ...(resolved
            ? [
                { label: 'Solved', cell: (i: AdminReconciliationIssue) => when(i.resolvedAt) },
                {
                  label: 'How',
                  cell: (i: AdminReconciliationIssue) =>
                    i.resolution ?? <span className="muted">Not written down</span>,
                },
              ]
            : []),
          ...(maySolve
            ? [
                {
                  label: '',
                  end: true,
                  cell: (i: AdminReconciliationIssue) => (
                    <Button size="sm" onClick={() => setSolving(i)}>
                      Mark solved<span className="sr-only">: {i.entityId}</span>
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
      />
      {solving && (
        <ConfirmAction
          title={`Mark solved: ${name(solving)}`}
          lead="Only when the money is right on both sides. This takes it off the list; it moves no money and changes no payment, refund or payout."
          label="Mark solved"
          path={`reconciliation/${solving.id}/resolve`}
          body={(reason) => ({ reason })}
          reasonLabel="How it was solved"
          reasonHint="Shown under Solved and kept in the audit log."
          done="Marked solved"
          onClose={() => setSolving(null)}
          onDone={() => {
            list.reload();
            onSolved();
            refresh();
          }}
        />
      )}
    </>
  );
}

function Lines({ type, onType }: { type: string; onType: (v: string) => void }) {
  const list = useList<AdminReconciliationItem>(withQuery('reconciliation/items', { type }));
  return (
    <>
      <div className="toolbar">
        <SelectField
          label="Kind"
          value={type}
          onChange={onType}
          options={[['', 'Everything'], ...Object.entries(RECON_TYPE)]}
        />
      </div>
      <ListView
        {...list}
        caption="Razorpay’s report"
        rowKey={(i) => i.id}
        empty="Razorpay’s report is empty so far"
        emptyIcon={FileSearch}
        emptyNote="Lines appear after the first nightly check that finds settled payments."
        columns={[
          { label: 'Day', cell: (i) => calendarDay(i.day) },
          { label: 'Kind', cell: (i) => RECON_TYPE[i.type] ?? words(i.type) },
          { label: 'Razorpay id', wide: true, cell: (i) => <code>{i.entityId}</code> },
          { label: 'Amount', end: true, cell: (i) => money(i.amountPaise) },
          {
            label: 'Fee and tax',
            end: true,
            wide: true,
            cell: (i) => money(i.feePaise + i.taxPaise),
          },
          {
            label: 'Settled to us',
            wide: true,
            cell: (i) => (i.settled ? 'Yes' : <span className="muted">Not yet</span>),
          },
          {
            label: 'Result',
            cell: (i) =>
              i.matched ? (
                <Badge tone="good">Matches</Badge>
              ) : (
                <Badge tone="bad">Doesn’t match</Badge>
              ),
          },
        ]}
      />
    </>
  );
}
