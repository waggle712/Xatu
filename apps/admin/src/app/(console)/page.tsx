'use client';

import type { AdminDay, AdminOverview } from '@xatu/shared';
import {
  BadgeCheck,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Hourglass,
  IndianRupee,
  Package,
  Percent,
  Scale,
  ShoppingBag,
  Store,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useCounts } from '@/components/shell/counts';
import { attention } from '@/components/shell/nav';
import { useMay, useMe } from '@/components/staff-context';
import { BarList, type Point, TrendChart, TrendTable } from '@/components/ui/charts';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Delta,
  Empty,
  ErrorState,
  Kpi,
  Loading,
  MoreLink,
  PageHeader,
  Segment,
  Status,
  Thumb,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, count, day, money, moneyShort, plural } from '@/lib/client/format';
import { actionLabel, GRIEVANCE_CATEGORY, statusLabel } from '@/lib/client/labels';

const PERIODS = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
] as const;

const points = (series: AdminDay[], key: Exclude<keyof AdminDay, 'day'>): Point[] =>
  series.map((d) => ({ day: d.day, value: d[key] ?? 0 }));

export default function Dashboard() {
  const me = useMe();
  const may = useMay();
  const [days, setDays] = useState<number>(30);
  const { data: o, error, reload } = useData<AdminOverview>(`overview?days=${days}`);
  const { counts } = useCounts();
  const todo = counts ? attention(counts) : [];
  const first = me?.name?.split(' ')[0];

  return (
    <>
      <PageHeader
        title={first ? `Vanakkam, ${first}` : 'Dashboard'}
        lead={
          !counts
            ? 'How the marketplace is doing.'
            : todo.length
              ? `Waiting for staff: ${todo
                  .slice(0, 3)
                  .map((t) => t.text)
                  .join(', ')}${todo.length > 3 ? `, and ${todo.length - 3} more` : ''}.`
              : 'Nothing is waiting for staff right now.'
        }
        actions={<Segment label="Period" value={days} onChange={setDays} options={PERIODS} />}
      />
      {error ? (
        <div className="card">
          <ErrorState message={error} retry={reload} />
        </div>
      ) : !o ? (
        <div className="card">
          <Loading tall rows={7} />
        </div>
      ) : (
        <div className="stack loose">
          <Totals o={o} days={days} />
          <Shelf o={o} />
          <Trends o={o} />
          <div className="grid cols-2">
            <Categories o={o} days={days} />
            <OrderStates o={o} days={days} />
          </div>
          <div className="grid cols-2">
            <RecentOrders o={o} />
            <div className="stack loose">
              {o.kycWaiting && <KycWaiting o={o} />}
              <NewMakers o={o} />
            </div>
          </div>
          <div className="grid cols-2">
            <div className="stack loose">
              {o.grievances && <Grievances o={o} />}
              <Payouts />
            </div>
            {o.activity && may('GET /admin/audit') && <Activity o={o} />}
          </div>
        </div>
      )}
    </>
  );
}

function Totals({ o, days }: { o: AdminOverview; days: number }) {
  const { counts } = useCounts();
  const { totals: t, period, previous } = o;
  const kyc = counts?.kyc && (counts.kyc.submitted ?? 0) + (counts.kyc.in_review ?? 0);
  const disputes = (counts?.disputes.awaiting_seller ?? 0) + (counts?.disputes.under_review ?? 0);
  const due = counts?.settlements;
  // Money still to be paid out: waiting, approved, and sent to the bank but not confirmed.
  const dueRows = due ? [due.pending_approval, due.approved, due.exported].filter((x) => !!x) : [];
  const duePaise = dueRows.reduce((a, s) => a + s.netPaise, 0);
  const dueCount = dueRows.reduce((a, s) => a + s.count, 0);
  return (
    <div className="kpis">
      {t.salesPaise !== null && period.salesPaise !== null && previous.salesPaise !== null && (
        <Kpi
          icon={IndianRupee}
          label="Total sales"
          value={money(t.salesPaise)}
          note={
            <Delta
              text={money(period.salesPaise)}
              now={period.salesPaise}
              before={previous.salesPaise}
              days={days}
            />
          }
        />
      )}
      {t.commissionPaise !== null && (
        <Kpi
          icon={Percent}
          label="Commission earned"
          value={money(t.commissionPaise)}
          note="On completed orders"
          href="/commission"
        />
      )}
      <Kpi
        icon={ShoppingBag}
        label="Paid orders"
        value={count(t.orders)}
        note={
          <Delta
            text={count(period.orders)}
            now={period.orders}
            before={previous.orders}
            days={days}
          />
        }
        href="/orders"
      />
      <Kpi
        icon={Hourglass}
        label="Open orders"
        value={count(t.openOrders)}
        note="With makers now"
        href="/orders"
      />
      {t.customers !== null && (
        <Kpi
          icon={Users}
          label="Customers"
          value={count(t.customers)}
          note={
            <Delta
              text={`${count(period.customers)} new`}
              now={period.customers}
              before={previous.customers}
              days={days}
            />
          }
          href="/users?show=customers"
        />
      )}
      <Kpi
        icon={Store}
        label="Makers"
        value={count(t.makers)}
        note={
          <Delta
            text={`${count(period.makers)} new`}
            now={period.makers}
            before={previous.makers}
            days={days}
          />
        }
        href="/sellers"
      />
      <Kpi
        icon={Package}
        label="Products on sale"
        value={count(t.activeProducts)}
        note="Buyers can see these"
      />
      {typeof kyc === 'number' && (
        <Kpi
          icon={BadgeCheck}
          label="KYC waiting"
          value={count(kyc)}
          note={kyc ? 'Makers can’t be paid until approved' : 'All reviewed'}
          href="/kyc"
          alert={kyc > 0}
        />
      )}
      {counts && (
        <Kpi
          icon={Scale}
          label="Open disputes"
          value={count(disputes)}
          note={
            counts.disputes.under_review
              ? plural(counts.disputes.under_review, 'needs a decision', 'need a decision')
              : 'None need a decision'
          }
          href="/disputes"
          alert={!!counts.disputes.under_review}
        />
      )}
      {due && (
        <Kpi
          icon={Wallet}
          label="Payouts due"
          value={money(duePaise)}
          note={plural(dueCount, 'payout')}
          href="/settlements"
        />
      )}
    </div>
  );
}

/** Money that is on its way to makers, by the step it waits in. */
function Payouts() {
  const { counts } = useCounts();
  const s = counts?.settlements;
  if (!s) return null;
  const steps = (['pending_approval', 'approved', 'exported'] as const).map((k) => ({
    k,
    count: s[k]?.count ?? 0,
    paise: s[k]?.netPaise ?? 0,
  }));
  return (
    <Card
      title="Payouts to finish"
      action={<MoreLink href="/settlements">All settlements</MoreLink>}
      flush
    >
      {steps.every((x) => x.count === 0) ? (
        <Empty icon={Wallet} title="Every maker is paid" small />
      ) : (
        <ul className="mini-list">
          {steps.map((x) => (
            <li key={x.k}>
              <Link className="row-link" href={`/settlements?status=${x.k}`}>
                <Status kind="settlement" value={x.k} />
              </Link>
              <div className="end">
                <div className="strong num">{money(x.paise)}</div>
                <div className="muted small">{plural(x.count, 'payout')}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The newest real listings, standing on a shelf. Photos are the makers' own. */
function Shelf({ o }: { o: AdminOverview }) {
  const items = o.newProducts?.filter((p) => p.photoUrl) ?? [];
  if (items.length === 0) return null;
  return (
    <section className="card">
      <div className="card-head">
        <h2>New on the shelf</h2>
        <MoreLink href="/products?moderation=live">All live products</MoreLink>
      </div>
      <div className="shelf">
        <div className="shelf-items">
          {items.map((p) => (
            <Link key={p.id} href={`/products/${p.id}`} className="shelf-item">
              <div className="pic">
                <img src={p.photoUrl!} alt="" loading="lazy" />
              </div>
              <div className="meta">
                <div className="strong clip">{p.title}</div>
                <div className="muted small clip">{p.shop.businessName}</div>
                {p.moderationStatus === 'held' && (
                  <Status kind="moderation" value={p.moderationStatus} />
                )}
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

type Measure = 'salesPaise' | 'orders' | 'commissionPaise' | 'customers' | 'makers';
const MEASURES: { key: Measure; label: string; money?: boolean }[] = [
  { key: 'salesPaise', label: 'Sales', money: true },
  { key: 'orders', label: 'Orders' },
  { key: 'commissionPaise', label: 'Commission earned', money: true },
  { key: 'customers', label: 'New customers' },
  { key: 'makers', label: 'New makers' },
];

function Trends({ o }: { o: AdminOverview }) {
  const may = useMay();
  const shown = MEASURES.filter((m) =>
    m.money ? o.totals.salesPaise !== null : m.key !== 'customers' || may('GET /admin/users'),
  );
  const [picked, setPicked] = useState<Measure>(shown[0]!.key);
  const [table, setTable] = useState(false);
  const main = shown.find((m) => m.key === picked) ?? shown[0]!;
  const series = points(o.series, main.key);
  const total = (key: Measure) => points(o.series, key).reduce((a, p) => a + p.value, 0);
  const show = (m: (typeof MEASURES)[number]) => (v: number) => (m.money ? money(v) : count(v));
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>
            {main.label}: {show(main)(total(main.key))}
          </h2>
          <p>Last {o.days} days, by day (Indian time)</p>
        </div>
        <Button size="sm" onClick={() => setTable(!table)} aria-pressed={table}>
          {table ? 'Show the chart' : 'Show the numbers'}
        </Button>
      </div>
      <div className="card-body">
        {table ? (
          <TrendTable points={series} label={main.label} format={show(main)} />
        ) : (
          <TrendChart
            points={series}
            label={main.label}
            format={show(main)}
            axisFormat={main.money ? moneyShort : count}
          />
        )}
      </div>
      <div className="trend-picks">
        {shown.map((m) => (
          <button
            key={m.key}
            type="button"
            aria-pressed={m.key === main.key}
            onClick={() => setPicked(m.key)}
          >
            <span className="muted small">{m.label}</span>
            <span className="strong num">{show(m)(total(m.key))}</span>
            <Spark points={points(o.series, m.key)} />
          </button>
        ))}
      </div>
    </section>
  );
}

/** Only the shape of a measure, beside its total. */
function Spark({ points: p }: { points: Point[] }) {
  const max = Math.max(1, ...p.map((x) => x.value));
  const d = p
    .map((x, i) => {
      const at = `${((i / Math.max(1, p.length - 1)) * 100).toFixed(1)} ${(25 - (x.value / max) * 22).toFixed(1)}`;
      return `${i ? 'L' : 'M'}${at}`;
    })
    .join('');
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden>
      <path
        d={d}
        fill="none"
        stroke="var(--chart)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Categories({ o, days }: { o: AdminOverview; days: number }) {
  const rupees = o.totals.salesPaise !== null;
  return (
    <Card title="Categories" note={`Paid orders in the last ${days} days`}>
      {o.categories.length === 0 ? (
        <Empty icon={Boxes} title={`No sales in the last ${days} days`} small />
      ) : (
        <BarList
          rows={o.categories.map((c) => ({
            key: c.id ?? 'none',
            name: c.nameEn,
            value: rupees ? (c.salesPaise ?? 0) : c.items,
            text: rupees
              ? `${money(c.salesPaise ?? 0)}, ${plural(c.items, 'item')}`
              : plural(c.items, 'item'),
          }))}
        />
      )}
    </Card>
  );
}

function OrderStates({ o, days }: { o: AdminOverview; days: number }) {
  // The biggest ones; the Orders page has a tab for every state.
  const top = o.statuses.slice(0, 6);
  const rest = o.statuses.slice(6).reduce((a, s) => a + s.count, 0);
  return (
    <Card title="Where orders are" note={`Orders placed in the last ${days} days`}>
      {o.statuses.length === 0 ? (
        <Empty icon={ClipboardList} title={`No orders in the last ${days} days`} small />
      ) : (
        <BarList
          rows={[
            ...top.map((s) => ({
              key: s.status,
              name: statusLabel('order', s.status).label,
              value: s.count,
              text: count(s.count),
              href: `/orders?status=${s.status}`,
            })),
            ...(rest > 0
              ? [
                  {
                    key: 'rest',
                    name: 'Every other state',
                    value: rest,
                    text: count(rest),
                    href: '/orders',
                  },
                ]
              : []),
          ]}
        />
      )}
    </Card>
  );
}

function RecentOrders({ o }: { o: AdminOverview }) {
  return (
    <Card title="Latest orders" action={<MoreLink href="/orders">All orders</MoreLink>} flush>
      {o.recentOrders.length === 0 ? (
        <Empty icon={ShoppingBag} title="No orders yet" small />
      ) : (
        <ul className="mini-list">
          {o.recentOrders.map((r) => (
            <li key={r.id}>
              <Who
                photo={<Thumb src={r.item?.photoUrl} icon={Package} />}
                href={`/orders/${r.id}`}
                title={r.item?.title ?? r.code}
                sub={`${r.shop.businessName}, ${ago(r.createdAt)}`}
              />
              <div className="end">
                <div className="strong num">{money(r.totalPaise)}</div>
                <Status kind="order" value={r.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function KycWaiting({ o }: { o: AdminOverview }) {
  const rows = o.kycWaiting ?? [];
  return (
    <Card title="Waiting for KYC" action={<MoreLink href="/kyc">Open KYC</MoreLink>} flush>
      {rows.length === 0 ? (
        <Empty icon={BadgeCheck} title="Every maker is reviewed" small />
      ) : (
        <ul className="mini-list">
          {rows.map((k) => (
            <li key={k.sellerId}>
              <Who
                photo={<Avatar name={k.shop.businessName} src={k.shop.photoUrl} />}
                href={`/kyc?shop=${k.sellerId}`}
                title={k.shop.businessName}
                sub={k.submittedAt ? `Sent ${ago(k.submittedAt)}` : undefined}
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function NewMakers({ o }: { o: AdminOverview }) {
  return (
    <Card title="Newest makers" action={<MoreLink href="/sellers">All makers</MoreLink>} flush>
      {o.newMakers.length === 0 ? (
        <Empty icon={Store} title="No makers yet" small />
      ) : (
        <ul className="mini-list">
          {o.newMakers.slice(0, 4).map((s) => (
            <li key={s.id}>
              <Who
                photo={<Avatar name={s.businessName} src={s.photoUrl} />}
                href={`/sellers/${s.id}`}
                title={s.businessName}
                sub={[s.areaName ?? s.city, `joined ${day(s.createdAt)}`]
                  .filter(Boolean)
                  .join(', ')}
              />
              <Status kind="seller" value={s.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Grievances({ o }: { o: AdminOverview }) {
  const rows = o.grievances ?? [];
  return (
    <Card
      title="Open grievances"
      action={<MoreLink href="/grievances">All grievances</MoreLink>}
      flush
    >
      {rows.length === 0 ? (
        <Empty icon={ClipboardCheck} title="No open grievances" small />
      ) : (
        <ul className="mini-list">
          {rows.map((g) => {
            const late = new Date(g.dueAt).getTime() < Date.now();
            return (
              <li key={g.id}>
                <div>
                  <Link
                    className="row-link strong"
                    href={`/grievances?ticket=${encodeURIComponent(g.ticket)}`}
                  >
                    {g.ticket}
                  </Link>
                  <div className="muted small">{GRIEVANCE_CATEGORY[g.category] ?? g.category}</div>
                </div>
                <div className="end">
                  {late ? (
                    <Badge tone="bad">Late</Badge>
                  ) : (
                    <Status kind="grievance" value={g.status} />
                  )}
                  <div className="muted small">Due {ago(g.dueAt)}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function Activity({ o }: { o: AdminOverview }) {
  const rows = o.activity ?? [];
  return (
    <Card title="Staff activity" action={<MoreLink href="/audit">Audit log</MoreLink>} flush>
      <ul className="mini-list">
        {rows.map((a) => (
          <li key={a.id}>
            <Who
              photo={<Avatar name={a.adminName ?? 'S'} />}
              title={actionLabel(a.action)}
              sub={`${a.adminName ?? 'A staff member'}, ${ago(a.createdAt)}`}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
}
