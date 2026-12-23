'use client';

import { type AdminMakerCommission, MAX_COMMISSION_BPS } from '@xatu/shared';
import { Percent, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ListView } from '@/components/list-view';
import { useCounts } from '@/components/shell/counts';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Facts,
  Kpi,
  Loading,
  Notice,
  PageHeader,
  Segment,
  Status,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago, count, day, money, percent } from '@/lib/client/format';

interface Rule {
  id: string;
  name: string;
  categoryId: string | null;
  rateBps: number;
  validFrom: string;
  validTo: string | null;
}
interface Proposal extends Omit<Rule, 'validTo'> {
  reason: string;
  status: string;
  proposedById: string;
  proposedByName: string | null;
  decidedByName: string | null;
  decisionReason: string | null;
  createdAt: string;
}
interface Category {
  id: string;
  nameEn: string;
}

export default function Commission() {
  const may = useMay();
  const { refresh } = useCounts();
  const { data, error, reload } = useData<{ rules: Rule[]; proposals: Proposal[] }>('commission');
  const [categories, setCategories] = useState<Category[]>([]);
  const [proposing, setProposing] = useState(false);
  const [days, setDays] = useState<number>(30);
  const makers = useData<{ items: AdminMakerCommission[] }>(`commission/makers?days=${days}`);
  useEffect(() => {
    fetch('/api/categories')
      .then((r) => (r.ok ? (r.json() as Promise<Category[]>) : []))
      .then(setCategories)
      .catch(() => {});
  }, []);
  const catName = (id: string | null) =>
    id ? (categories.find((c) => c.id === id)?.nameEn ?? 'One category') : 'Every other category';
  const changed = () => {
    reload();
    refresh();
  };

  if (error || !data) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const now = Date.now();
  const state = (r: Rule) =>
    new Date(r.validFrom).getTime() > now
      ? 'later'
      : r.validTo && new Date(r.validTo).getTime() <= now
        ? 'over'
        : 'now';
  const current = data.rules.filter((r) => state(r) === 'now');
  const base = current.find((r) => r.categoryId === null);
  const special = current.filter((r) => r.categoryId !== null);
  const waiting = data.proposals.filter((p) => p.status === 'pending');
  const decided = data.proposals.filter((p) => p.status !== 'pending');
  const earned = makers.data?.items.reduce((a, m) => a + m.commissionPaise, 0);
  return (
    <>
      <PageHeader
        title="Commission"
        lead="Our share of the items a maker sells. One admin proposes a change and a different admin approves it. Orders already placed keep their old rate."
        actions={
          may('POST /admin/commission/proposals') && (
            <Button variant="primary" icon={Plus} onClick={() => setProposing(true)}>
              Propose a change
            </Button>
          )
        }
      />
      <div className="stack loose">
        <div className="kpis">
          <Kpi
            icon={Percent}
            label="Rate now"
            value={base ? percent(base.rateBps) : 'Not set'}
            note={base ? `Since ${day(base.validFrom)}` : 'Orders cannot be priced without a rule'}
            alert={!base}
          />
          <Kpi
            label="Categories with their own rate"
            value={count(special.length)}
            note={
              special.map((r) => `${catName(r.categoryId)} ${percent(r.rateBps)}`).join(', ') ||
              'All use the rate above'
            }
          />
          <Kpi
            label={`Earned in ${days} days`}
            value={earned === undefined ? '…' : money(earned)}
            note="On completed orders"
          />
        </div>

        {waiting.length > 0 && (
          <Card title="Waiting for approval">
            <div className="stack loose">
              {waiting.map((p) => (
                <Waiting key={p.id} p={p} category={catName(p.categoryId)} onDone={changed} />
              ))}
            </div>
          </Card>
        )}

        <Card
          title="Commission by maker"
          note="Completed orders in the period"
          action={
            <Segment
              label="Period"
              value={days}
              onChange={setDays}
              options={[
                { value: 7, label: '7 days' },
                { value: 30, label: '30 days' },
                { value: 90, label: '90 days' },
              ]}
            />
          }
          flush
        >
          <ListView
            bare
            items={makers.data?.items ?? []}
            state={makers.error ? 'error' : makers.data ? 'ready' : 'loading'}
            error={makers.error}
            reload={makers.reload}
            more={null}
            caption="Commission by maker"
            rowKey={(m) => m.shop.id}
            empty={`No completed orders in the last ${days} days`}
            emptyIcon={Percent}
            columns={[
              {
                label: 'Maker',
                cell: (m) => (
                  <Who
                    photo={<Avatar name={m.shop.businessName} src={m.shop.photoUrl} />}
                    href={`/sellers/${m.shop.id}`}
                    title={m.shop.businessName}
                    sub={`@${m.shop.handle}`}
                  />
                ),
              },
              { label: 'Orders', end: true, cell: (m) => count(m.orders) },
              { label: 'Items sold for', end: true, cell: (m) => money(m.itemsPaise) },
              {
                label: 'Share',
                end: true,
                wide: true,
                cell: (m) =>
                  m.itemsPaise
                    ? percent(Math.round((m.commissionPaise / m.itemsPaise) * 10_000))
                    : '—',
              },
              {
                label: 'Commission',
                end: true,
                cell: (m) => <strong>{money(m.commissionPaise)}</strong>,
              },
            ]}
          />
        </Card>

        <Card title="Rules" note="Old rules stay, so every past order can be explained" flush>
          <ListView
            bare
            items={data.rules}
            state="ready"
            error=""
            reload={reload}
            more={null}
            caption="Commission rules"
            rowKey={(r) => r.id}
            empty="No rules yet"
            emptyIcon={Percent}
            columns={[
              { label: 'Rule', cell: (r) => <span className="strong">{r.name}</span> },
              { label: 'For', cell: (r) => catName(r.categoryId) },
              { label: 'Rate', end: true, cell: (r) => percent(r.rateBps) },
              { label: 'From', wide: true, cell: (r) => when(r.validFrom) },
              {
                label: 'Until',
                wide: true,
                cell: (r) => (r.validTo ? when(r.validTo) : 'No end'),
              },
              {
                label: 'State',
                cell: (r) =>
                  state(r) === 'now' ? (
                    <Badge tone="good">In use</Badge>
                  ) : state(r) === 'later' ? (
                    <Badge tone="info">Starts later</Badge>
                  ) : (
                    <Badge>Ended</Badge>
                  ),
              },
            ]}
          />
        </Card>

        <Card title="Past decisions" flush>
          {decided.length === 0 ? (
            <Empty icon={Percent} title="No change was proposed and decided yet" small />
          ) : (
            <ul className="mini-list">
              {decided.map((p) => (
                <li key={p.id}>
                  <div>
                    <div className="strong">
                      {p.name}, {percent(p.rateBps)}
                    </div>
                    <div className="muted small">
                      {catName(p.categoryId)}. Proposed by {p.proposedByName ?? 'an admin'}
                      {p.decidedByName && `, decided by ${p.decidedByName}`}, {ago(p.createdAt)}
                    </div>
                    {p.decisionReason && <div className="small prose">{p.decisionReason}</div>}
                  </div>
                  <Status kind="proposal" value={p.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {proposing && (
        <Propose categories={categories} onClose={() => setProposing(false)} onDone={changed} />
      )}
    </>
  );
}

function Waiting(props: { p: Proposal; category: string; onDone: () => void }) {
  const { p } = props;
  const may = useMay();
  const me = useMe();
  const [open, setOpen] = useState<'approve' | 'reject' | null>(null);
  const mine = p.proposedById === me?.userId;
  return (
    <div className="stack">
      <Facts
        items={[
          ['Change', <strong key="n">{p.name}</strong>],
          ['New rate', `${percent(p.rateBps)} for ${props.category.toLowerCase()}`],
          ['Starts', `${when(p.validFrom)}, or at approval if that is later`],
          ['Proposed by', `${p.proposedByName ?? 'an admin'}, ${ago(p.createdAt)}`],
          ['Why', p.reason],
        ]}
      />
      {mine && <Notice>You proposed this, so another admin must approve it.</Notice>}
      <div className="row">
        {!mine && may('POST /admin/commission/proposals/:id/approve') && (
          <Button variant="primary" onClick={() => setOpen('approve')}>
            Approve
          </Button>
        )}
        {may('POST /admin/commission/proposals/:id/reject') && (
          <Button variant="danger" onClick={() => setOpen('reject')}>
            Reject
          </Button>
        )}
      </div>
      {open && (
        <ConfirmAction
          title={
            open === 'approve'
              ? `Set ${percent(p.rateBps)} for ${props.category.toLowerCase()}?`
              : 'Reject this change?'
          }
          lead={
            open === 'approve'
              ? 'New orders use this rate from its start. Orders already placed keep theirs.'
              : 'The rate stays as it is.'
          }
          label={open === 'approve' ? 'Approve' : 'Reject'}
          danger={open === 'reject'}
          path={`commission/proposals/${p.id}/${open}`}
          body={(reason) => ({ reason })}
          done={open === 'approve' ? 'Commission change approved' : 'Commission change rejected'}
          onClose={() => setOpen(null)}
          onDone={props.onDone}
        />
      )}
    </div>
  );
}

function Propose(props: { categories: Category[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: '', categoryId: '', rate: '', start: '' });
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value });
  return (
    <ConfirmAction
      title="Propose a commission change"
      lead="Nothing changes until a different admin approves it."
      label="Send for approval"
      path="commission/proposals"
      body={(reason) => {
        const bps = Math.round(Number(form.rate) * 100);
        if (form.name.trim().length < 3) return 'Give the rule a name of at least 3 characters.';
        if (!form.rate.trim() || !Number.isFinite(bps) || bps < 0 || bps > MAX_COMMISSION_BPS)
          return `The rate must be from 0 to ${MAX_COMMISSION_BPS / 100}%.`;
        const start = form.start ? new Date(form.start) : new Date();
        return {
          name: form.name.trim(),
          categoryId: form.categoryId || null,
          rateBps: bps,
          validFrom: start.toISOString(),
          reason,
        };
      }}
      done="Proposed. Another admin must approve it."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <label className="field">
        Name
        <input
          className="input"
          value={form.name}
          onChange={set('name')}
          placeholder="Launch rate"
          maxLength={120}
        />
      </label>
      <div className="grid cols-2">
        <label className="field">
          Rate (%)
          <input className="input" inputMode="decimal" value={form.rate} onChange={set('rate')} />
        </label>
        <label className="field">
          For
          <select className="input" value={form.categoryId} onChange={set('categoryId')}>
            <option value="">Every other category</option>
            {props.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameEn}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        Starts
        <input className="input" type="datetime-local" value={form.start} onChange={set('start')} />
        <span className="hint">Leave empty to start when it is approved.</span>
      </label>
    </ConfirmAction>
  );
}
