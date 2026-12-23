'use client';

import type { AdminUserDetail } from '@xatu/shared';
import { MapPin, MessageSquareWarning, Package, ShoppingBag, Store } from 'lucide-react';
import Link from 'next/link';
import { use } from 'react';
import { useCrumb } from '@/components/shell/topbar';
import {
  Avatar,
  Badge,
  Card,
  Empty,
  ErrorState,
  Facts,
  Kpi,
  LinkButton,
  Loading,
  PageHeader,
  Status,
  Thumb,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago, count, day, money } from '@/lib/client/format';
import { DISPUTE_REASON, GRIEVANCE_CATEGORY, ROLE_NAMES } from '@/lib/client/labels';

export default function Customer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: u, error, reload } = useData<AdminUserDetail>(`users/${id}`);
  const name = u ? (u.name ?? u.phone) : null;
  useCrumb(name);
  if (error || !u) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const support = [
    ...u.disputes.map((d) => ({
      key: d.id,
      href: `/disputes/${d.id}`,
      title: `Dispute on ${d.orderCode}`,
      sub: DISPUTE_REASON[d.reason] ?? d.reason,
      at: d.createdAt,
      status: <Status kind="dispute" value={d.status} />,
    })),
    ...u.grievances.map((g) => ({
      key: g.id,
      href: `/grievances?ticket=${encodeURIComponent(g.ticket)}&status=${g.status}`,
      title: `Grievance ${g.ticket}`,
      sub: GRIEVANCE_CATEGORY[g.category] ?? g.category,
      at: g.createdAt,
      status: <Status kind="grievance" value={g.status} />,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <>
      <PageHeader
        title={
          <span className="row">
            <Avatar name={u.name ?? '?'} lg />
            {u.name ?? 'No name yet'}
          </span>
        }
        badges={
          <>
            {u.deletedAt ? <Badge>Deleted</Badge> : <Status kind="user" value={u.status} />}
            {u.staffMember?.active && (
              <Badge tone="info">Staff, {ROLE_NAMES[u.staffMember.role as 'ops']}</Badge>
            )}
          </>
        }
        actions={
          u.shop && (
            <LinkButton href={`/sellers/${u.shop.id}`} icon={Store}>
              Open their shop
            </LinkButton>
          )
        }
      />
      <div className="stack loose">
        <div className="kpis">
          <Kpi label="Paid orders" value={count(u.orderCount)} />
          <Kpi label="Spent" value={money(u.spentPaise)} note="Without refunded orders" />
          <Kpi label="Shops followed" value={count(u.following)} />
          <Kpi label="Products saved" value={count(u.savedProducts)} />
          <Kpi label="Reviews written" value={count(u.reviews)} />
        </div>
        <div className="grid main-side">
          <div className="stack loose">
            <Card title="Orders" note={u.orders.length === 20 ? 'The latest 20' : undefined} flush>
              {u.orders.length === 0 ? (
                <Empty icon={ShoppingBag} title="No orders yet" small />
              ) : (
                <ul className="mini-list">
                  {u.orders.map((o) => (
                    <li key={o.id}>
                      <Who
                        photo={<Thumb src={o.item?.photoUrl} icon={Package} />}
                        href={`/orders/${o.id}`}
                        title={o.item?.title ?? o.code}
                        sub={`${o.code}, ${o.shop.businessName}, ${day(o.createdAt)}`}
                      />
                      <div className="end">
                        <div className="strong num">{money(o.totalPaise)}</div>
                        <Status kind="order" value={o.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title="Support history" flush>
              {support.length === 0 ? (
                <Empty icon={MessageSquareWarning} title="No disputes or grievances" small />
              ) : (
                <ul className="mini-list">
                  {support.map((s) => (
                    <li key={s.key}>
                      <div>
                        <Link className="row-link strong" href={s.href}>
                          {s.title}
                        </Link>
                        <div className="muted small">
                          {s.sub}, {ago(s.at)}
                        </div>
                      </div>
                      {s.status}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div className="stack loose side-col">
            <Card title="About">
              <Facts
                items={[
                  ['Phone', u.phone],
                  ['Language', u.language === 'ta' ? 'Tamil' : 'English'],
                  ['City', u.city],
                  ['Joined', when(u.createdAt)],
                  ['Last sign-in', u.lastSignInAt ? when(u.lastSignInAt) : 'Never'],
                  !!u.deletionRequestedAt && ['Asked to delete', when(u.deletionRequestedAt)],
                  !!u.deletedAt && ['Deleted', when(u.deletedAt)],
                ]}
              />
            </Card>
            <Card title="Addresses">
              {u.addresses.length === 0 ? (
                <Empty icon={MapPin} title="No saved address" small />
              ) : (
                <ul className="stack">
                  {u.addresses.map((a) => (
                    <li key={a.id}>
                      <div className="row tight">
                        <span className="strong">{a.name}</span>
                        {a.isDefault && <Badge>Default</Badge>}
                      </div>
                      <div>
                        {a.lines}, {a.city} {a.pincode}
                      </div>
                      <div className="muted small">{a.phone}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
