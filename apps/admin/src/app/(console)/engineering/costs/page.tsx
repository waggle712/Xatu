'use client';

import {
  type AssetView,
  COST_CATEGORIES,
  type CostCategory,
  type CostEvery,
  type CostsView,
  type CostView,
  CURRENCIES,
  type Currency,
  type FileRef,
  perMonth,
} from '@xatu/shared';
import { ChevronLeft, ChevronRight, Plus, ReceiptIndianRupee, Wallet } from 'lucide-react';
import { useState } from 'react';
import { amount, choices, monthName, thisMonth, toMinor } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { FileLink, FilePicker, TextField } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
import { BarList } from '@/components/ui/charts';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField, useFilters, withQuery } from '@/components/ui/filters';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Facts,
  Loading,
  Notice,
  PageHeader,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, plural } from '@/lib/client/format';

const CATEGORIES: Record<CostCategory, string> = {
  hosting: 'Servers',
  database: 'Database',
  storage: 'Photos and files',
  domains: 'Domains',
  messages: 'Phone codes and messages',
  payments: 'Payment provider',
  builds: 'App builds and stores',
  monitoring: 'Error reports and numbers',
  tools: 'Tools',
  other: 'Other',
};
const EVERY: Record<CostEvery, string> = {
  monthly: 'Every month',
  yearly: 'Every year',
  usage: 'By use',
  once: 'Once',
};
const step = (month: string, by: number) => {
  const d = new Date(`${month}-15T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};

export default function Costs() {
  const may = useMay()('POST /admin/people/eng/costs');
  const { values, set } = useFilters(['month']);
  const month = /^20\d\d-(0[1-9]|1[0-2])$/.test(values.month) ? values.month : thisMonth();
  const { data: c, error, reload } = useData<CostsView>(withQuery('people/eng/costs', { month }));
  const [add, setAdd] = useState(false);
  const [budget, setBudget] = useState(false);
  const [wrong, setWrong] = useState<CostView | null>(null);
  if (error) return <ErrorState message={error} retry={reload} />;
  const go = (m: string) => set({ month: m === thisMonth() ? '' : m });
  return (
    <>
      <PageHeader
        title="Engineering costs"
        lead="Real bills and our own estimates, always kept apart. Rupees and dollars are not added together."
        actions={
          may && (
            <>
              <Button icon={Wallet} onClick={() => setBudget(true)}>
                Budget
              </Button>
              <Button variant="primary" icon={Plus} onClick={() => setAdd(true)}>
                Add a bill or estimate
              </Button>
            </>
          )
        }
      />
      <div className="month-nav" style={{ marginBottom: '1rem' }}>
        <Button size="sm" icon={ChevronLeft} onClick={() => go(step(month, -1))}>
          <span className="sr-only">Month before</span>
        </Button>
        <strong aria-live="polite">{monthName(month)}</strong>
        <Button
          size="sm"
          icon={ChevronRight}
          disabled={month >= thisMonth()}
          onClick={() => go(step(month, 1))}
        >
          <span className="sr-only">Next month</span>
        </Button>
      </div>
      {!c ? (
        <Loading tall />
      ) : (
        <div className="stack loose">
          {c.totals.length === 0 && (
            <Notice>
              No bill or estimate is entered yet, so the real cost is not known. Enter bills from
              the billing pages of AWS, Cloudflare and the others.
            </Notice>
          )}
          <div className="grid cols-2">
            {c.totals.map((t) => (
              <Totals key={t.currency} view={c} t={t} />
            ))}
          </div>
          {c.withoutCost.length > 0 && (
            <Notice tone="warn">
              No cost is entered for {plural(c.withoutCost.length, 'thing')} in use:{' '}
              {c.withoutCost.map((a) => a.name).join(', ')}. Enter zero for a free plan.
            </Notice>
          )}
          <ListView<CostView>
            items={c.items}
            state="ready"
            error=""
            reload={reload}
            more={null}
            caption={`Entries for ${monthName(month)}`}
            rowKey={(x) => x.id}
            empty={`Nothing is entered for ${monthName(month)}`}
            emptyIcon={ReceiptIndianRupee}
            columns={[
              {
                label: 'What',
                cell: (x) => (
                  <>
                    <span className="strong">{x.label}</span>
                    <div className="muted small">
                      {CATEGORIES[x.category]}
                      {x.asset && `, ${x.asset.name}`}
                    </div>
                    <div className="muted small break">{x.source}</div>
                    {x.voided && (
                      <div className="small">
                        Crossed out by {x.voided.by ?? 'someone'}: {x.voided.reason}
                      </div>
                    )}
                    {x.file && <FileLink file={x.file} />}
                  </>
                ),
              },
              {
                label: 'Kind',
                cell: (x) =>
                  x.voided ? (
                    <Badge>Crossed out</Badge>
                  ) : x.kind === 'actual' ? (
                    <Badge tone="good">Bill</Badge>
                  ) : (
                    <Badge tone="warn">Estimate</Badge>
                  ),
              },
              { label: 'Paid', wide: true, cell: (x) => EVERY[x.every] },
              { label: 'Entered by', wide: true, cell: (x) => x.by ?? '—' },
              {
                label: 'Amount',
                end: true,
                cell: (x) => (
                  <>
                    <span
                      className="num"
                      style={x.voided ? { textDecoration: 'line-through' } : undefined}
                    >
                      {amount(x.amountMinor, x.currency)}
                    </span>
                    {x.every === 'yearly' && (
                      <div className="muted small">{amount(perMonth(x), x.currency)} a month</div>
                    )}
                  </>
                ),
              },
              ...(may
                ? [
                    {
                      label: '',
                      end: true,
                      cell: (x: CostView) =>
                        !x.voided && (
                          <Button size="sm" onClick={() => setWrong(x)}>
                            Cross out<span className="sr-only"> {x.label}</span>
                          </Button>
                        ),
                    },
                  ]
                : []),
            ]}
          />
          <Card title="Renewals in the next 60 days">
            {c.renewals.length === 0 ? (
              <p className="muted">None with a known date.</p>
            ) : (
              <ul className="mini-list bare">
                {c.renewals.map((r) => (
                  <li key={r.id}>
                    <span>{r.name}</span>
                    <Badge tone={r.autoRenew ? 'info' : 'warn'}>
                      {calendarDay(r.renewsOn, true)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      {add && <CostForm month={month} onClose={() => setAdd(false)} onDone={reload} />}
      {budget && c && <BudgetForm view={c} onClose={() => setBudget(false)} onDone={reload} />}
      {wrong && (
        <ConfirmAction
          title={`Cross out “${wrong.label}”`}
          lead="It no longer counts, but everyone can still read it. Then enter the right one."
          label="Cross out"
          danger
          path={`people/eng/costs/${wrong.id}/void`}
          body={(reason) => ({ reason })}
          done="Crossed out"
          onClose={() => setWrong(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function Totals(props: { view: CostsView; t: CostsView['totals'][number] }) {
  const { view, t } = props;
  const of = (minor: number) => amount(minor, t.currency);
  const history = view.history.filter((h) => h.currency === t.currency);
  const before = history.find((h) => h.month === step(view.month, -1))?.actualMinor;
  const categories = view.byCategory.filter((b) => b.currency === t.currency);
  const over = t.budgetMinor !== null && t.actualMinor > t.budgetMinor;
  return (
    <Card
      title={t.currency === 'INR' ? 'In rupees' : 'In US dollars'}
      action={over ? <Badge tone="bad">Over budget</Badge> : undefined}
    >
      <div className="stack">
        <Facts
          money
          items={[
            ['Bills for this month', of(t.actualMinor), 'total'],
            ['Bills of the month before', before === undefined ? 'None entered' : of(before)],
            ['Our estimate for a month', t.estimateMinor > 0 ? of(t.estimateMinor) : 'None'],
            ['Our estimate for a year', t.estimateMinor > 0 ? of(t.estimateMinor * 12) : 'None'],
            ['Budget for a month', t.budgetMinor === null ? 'Not set' : of(t.budgetMinor)],
          ]}
        />
        {categories.length > 0 && (
          <div>
            <h3>Bills by kind</h3>
            <BarList
              rows={categories.map((b) => ({
                key: b.category,
                name: CATEGORIES[b.category],
                value: b.actualMinor,
                text: of(b.actualMinor),
              }))}
            />
          </div>
        )}
        {history.length > 1 && (
          <div>
            <h3>Bills by month</h3>
            <BarList
              rows={history.map((h) => ({
                key: h.month,
                name: monthName(h.month),
                value: h.actualMinor,
                text: of(h.actualMinor),
              }))}
            />
          </div>
        )}
      </div>
    </Card>
  );
}

function CostForm(props: { month: string; onClose: () => void; onDone: () => void }) {
  const assets = useData<AssetView[]>(
    useMay()('GET /admin/people/eng/assets') ? 'people/eng/assets' : null,
  );
  const [kind, setKind] = useState('actual');
  const [category, setCategory] = useState<string>('hosting');
  const [label, setLabel] = useState('');
  const [assetId, setAsset] = useState('');
  const [every, setEvery] = useState<string>('monthly');
  const [text, setText] = useState('');
  const [currency, setCurrency] = useState<string>('INR');
  const [month, setMonth] = useState(props.month);
  const [source, setSource] = useState('');
  const [files, setFiles] = useState<FileRef[]>([]);
  return (
    <ConfirmAction<{ overBudget: boolean }>
      wide
      title="Add a bill or estimate"
      lead="An entry can’t be changed later, only crossed out."
      label="Add"
      minReason={0}
      path="people/eng/costs"
      body={() => {
        const amountMinor = toMinor(text);
        if (amountMinor === null)
          return 'Enter the amount as a number, for example 1250 or 1250.50.';
        return {
          kind,
          category,
          label,
          assetId: assetId || null,
          every,
          amountMinor,
          currency,
          month,
          source,
          fileId: files[0]?.id ?? null,
        };
      }}
      done={(r) => (r.overBudget ? 'Added. This month is now over the budget.' : 'Added')}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="Kind"
        value={kind}
        onChange={setKind}
        options={[
          ['actual', 'A real bill'],
          ['estimate', 'An estimate'],
        ]}
      />
      <TextField
        label="What for"
        value={label}
        max={120}
        required
        hint={
          kind === 'estimate'
            ? 'A new estimate with the same words replaces the old one.'
            : undefined
        }
        onChange={setLabel}
      />
      <SelectField
        label="Group"
        value={category}
        onChange={setCategory}
        options={COST_CATEGORIES.map((x) => [x, CATEGORIES[x]] as const)}
      />
      <SelectField
        label="Belongs to"
        value={assetId}
        onChange={setAsset}
        options={[
          ['', 'Nothing on the list'],
          ...(assets.data ?? []).map((a) => [a.id, a.name] as const),
        ]}
      />
      <TextField label="Amount" value={text} max={12} required onChange={setText} />
      <SelectField
        label="Currency"
        value={currency}
        onChange={setCurrency}
        options={CURRENCIES.map((x) => [x, x === 'INR' ? 'Rupees' : 'US dollars'] as const)}
      />
      <SelectField label="Paid" value={every} onChange={setEvery} options={choices(EVERY)} />
      <TextField label="Month" type="month" value={month} required onChange={setMonth} />
      <TextField
        label={kind === 'actual' ? 'Bill number' : 'Where the estimate comes from'}
        value={source}
        max={300}
        required
        wide
        onChange={setSource}
      />
      <FilePicker label="Attach the bill" max={1} files={files} onChange={setFiles} />
    </ConfirmAction>
  );
}

function BudgetForm(props: { view: CostsView; onClose: () => void; onDone: () => void }) {
  const [currency, setCurrency] = useState<Currency>('INR');
  const now = props.view.totals.find((t) => t.currency === currency)?.budgetMinor ?? null;
  const [text, setText] = useState('');
  return (
    <ConfirmAction
      title="Budget for a month"
      lead="When the bills of a month go over it, everyone who records costs gets a notice. It stops nothing."
      label="Save"
      path="people/eng/budget"
      body={(reason) => {
        const monthlyMinor = text.trim() === '' ? null : toMinor(text);
        if (text.trim() !== '' && monthlyMinor === null) return 'Enter the amount as a number.';
        return { currency, monthlyMinor, reason };
      }}
      done="Saved"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="Currency"
        value={currency}
        onChange={(v) => setCurrency(v as Currency)}
        options={CURRENCIES.map((x) => [x, x === 'INR' ? 'Rupees' : 'US dollars'] as const)}
      />
      <TextField
        label="At most, for a month"
        value={text}
        max={12}
        hint={`Now: ${now === null ? 'not set' : amount(now, currency)}. Empty takes it away.`}
        onChange={setText}
      />
    </ConfirmAction>
  );
}
