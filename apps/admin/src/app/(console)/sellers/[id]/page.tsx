'use client';

import type { AdminSellerDetail } from '@xatu/shared';
import { BadgeCheck, Boxes, Package, ShoppingBag, UserRound } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { SellerActions } from '@/components/seller-actions';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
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
  Notice,
  Status,
  Tabs,
  Thumb,
  Timeline,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { count, day, money, plural } from '@/lib/client/format';
import { actionLabel, statusLabel } from '@/lib/client/labels';

type View = 'about' | 'products' | 'orders' | 'kyc' | 'history';

export default function Maker({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: s, error, reload } = useData<AdminSellerDetail>(`sellers/${id}`);
  const { refresh } = useCounts();
  const [view, setView] = useState<View>('about');
  useCrumb(s?.businessName);
  if (error || !s) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const changed = () => {
    reload();
    refresh();
  };
  const sum = (r: Record<string, number>) => Object.values(r).reduce((a, n) => a + n, 0);
  return (
    <>
      <section className="card cover-head">
        <div className="cover">{s.coverUrl && <img src={s.coverUrl} alt="" />}</div>
        <div className="about">
          <div className="who-cell">
            <Avatar name={s.businessName} src={s.photoUrl} lg />
            <div className="stack tight">
              <h1>{s.businessName}</h1>
              <div className="muted">
                {[`@${s.handle}`, s.categoryName, [s.areaName, s.city].filter(Boolean).join(', ')]
                  .filter(Boolean)
                  .join(', ')}
              </div>
              <div className="row tight">
                <Status kind="seller" value={s.status} />
                <Status kind="verification" value={s.verificationStatus} />
                {s.payoutsHeldAt && <Badge tone="bad">Payouts held</Badge>}
              </div>
            </div>
          </div>
          <SellerActions seller={s} onChanged={changed} />
        </div>
      </section>
      {s.payoutsHeldAt && (
        <div style={{ marginBottom: '1.25rem' }}>
          <Notice tone="warn">
            Payouts are on hold since {when(s.payoutsHeldAt)}: {s.payoutsHeldReason}
          </Notice>
        </div>
      )}
      <Tabs<View>
        label="About this maker"
        value={view}
        onChange={setView}
        tabs={[
          { value: 'about', label: 'Overview' },
          { value: 'products', label: 'Products', n: s.productCount },
          { value: 'orders', label: 'Orders', n: sum(s.ordersByStatus) },
          ...(s.kyc ? [{ value: 'kyc' as const, label: 'KYC' }] : []),
          ...(s.history ? [{ value: 'history' as const, label: 'Staff history' }] : []),
        ]}
      />
      {view === 'about' && <About s={s} />}
      {view === 'products' && <Products s={s} />}
      {view === 'orders' && <Orders s={s} />}
      {view === 'kyc' && <Kyc s={s} />}
      {view === 'history' && (
        <Card title="What staff did here">
          {s.history?.length ? (
            <Timeline
              items={s.history.map((h) => ({
                key: h.id,
                title: actionLabel(h.action),
                sub: (
                  <>
                    {h.adminName ?? 'A staff member'}, {when(h.createdAt)}
                    {h.reason && <div className="prose">{h.reason}</div>}
                  </>
                ),
              }))}
            />
          ) : (
            <Empty icon={UserRound} title="No staff actions yet" small />
          )}
        </Card>
      )}
    </>
  );
}

function About({ s }: { s: AdminSellerDetail }) {
  const may = useMay();
  const ways = [
    s.pickupAvailable && 'Pickup',
    s.localDelivery && `Local delivery (${money(s.localDeliveryFeePaise)})`,
    s.courierAvailable && 'Courier',
  ].filter(Boolean);
  return (
    <div className="stack loose">
      <div className="kpis tight">
        {s.salesPaise !== null && <Kpi label="Sales" value={money(s.salesPaise)} />}
        {s.commissionPaise !== null && (
          <Kpi label="Commission" value={money(s.commissionPaise)} href="/commission" />
        )}
        <Kpi label="Paid orders" value={count(s.orderCount)} />
        <Kpi label="Products" value={count(s.productCount)} note="On sale or paused" />
        <Kpi
          label="Rating"
          value={s.rating.average ?? '—'}
          note={s.rating.count ? plural(s.rating.count, 'review') : 'No reviews yet'}
        />
        <Kpi label="Followers" value={count(s.followers)} />
        <Kpi
          label="Reels"
          value={count(s.reels)}
          href={may('GET /admin/reels') ? `/reels?shop=${encodeURIComponent(s.handle)}` : undefined}
        />
      </div>
      <div className="grid cols-2">
        <Card title="Story">
          {s.storyEn || s.storyTa ? (
            <div className="stack">
              {s.storyEn && <p className="prose">{s.storyEn}</p>}
              {s.storyTa && (
                <p className="prose" lang="ta">
                  {s.storyTa}
                </p>
              )}
            </div>
          ) : (
            <p className="muted">The maker has not written a story yet.</p>
          )}
        </Card>
        <Card title="Shop">
          <Facts
            items={[
              s.owner.phone !== null && [
                'Owner',
                <>
                  <Link key="o" href={`/users/${s.owner.id}`}>
                    {s.owner.name ?? 'No name yet'}
                  </Link>
                  <div className="muted small">{s.owner.phone}</div>
                </>,
              ],
              ['Area', [s.areaName, s.city, s.pincode].filter(Boolean).join(', ')],
              may('GET /admin/kyc') && ['Pickup address', s.pickupAddress],
              ['Hands over by', ways.length ? ways.join(', ') : null],
              ['Joined', day(s.createdAt)],
              ['Verified', s.verifiedAt ? day(s.verifiedAt) : 'Not yet'],
            ]}
          />
        </Card>
      </div>
    </div>
  );
}

function Products({ s }: { s: AdminSellerDetail }) {
  const may = useMay();
  if (s.products.length === 0) {
    return (
      <div className="card">
        <Empty icon={Boxes} title="Nothing on sale">
          Drafts and archived products are not listed here.
        </Empty>
      </div>
    );
  }
  return (
    <div className="tiles">
      {s.products.map((p) => (
        <article key={p.id} className="tile">
          <div className="pic">
            {p.photoUrl ? <img src={p.photoUrl} alt="" loading="lazy" /> : <Package size={28} />}
          </div>
          <div className="body">
            {may('GET /admin/products/:id') ? (
              <Link className="row-link strong" href={`/products/${p.id}`}>
                {p.title ?? 'Untitled'}
              </Link>
            ) : (
              <span className="strong">{p.title ?? 'Untitled'}</span>
            )}
            <span className="num">{p.fromPaise === null ? 'No price' : money(p.fromPaise)}</span>
            <span>
              {p.moderationStatus === 'live' ? (
                <Status kind="product" value={p.status} />
              ) : (
                <Status kind="moderation" value={p.moderationStatus} />
              )}
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

function Orders({ s }: { s: AdminSellerDetail }) {
  return (
    <Card
      title="Latest orders"
      note={Object.entries(s.ordersByStatus)
        .map(([k, n]) => `${statusLabel('order', k).label}: ${n}`)
        .join(', ')}
      action={
        <Link className="more" href={`/orders?shop=${s.id}`}>
          All of this shop’s orders
        </Link>
      }
      flush
    >
      {s.orders.length === 0 ? (
        <Empty icon={ShoppingBag} title="No orders yet" small />
      ) : (
        <ul className="mini-list">
          {s.orders.map((o) => (
            <li key={o.id}>
              <Who
                photo={<Thumb src={o.item?.photoUrl} icon={Package} />}
                href={`/orders/${o.id}`}
                title={o.item?.title ?? o.code}
                sub={`${o.code}, ${day(o.createdAt)}`}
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
  );
}

function Kyc({ s }: { s: AdminSellerDetail }) {
  const k = s.kyc!;
  const waiting = ['submitted', 'in_review'].includes(k.status);
  return (
    <Card
      title="KYC"
      action={
        waiting ? (
          <LinkButton href={`/kyc?shop=${s.id}`} size="sm" icon={BadgeCheck} variant="primary">
            Review
          </LinkButton>
        ) : undefined
      }
    >
      <Facts
        items={[
          ['Status', <Status key="s" kind="kyc" value={k.refused ? 'refused' : k.status} />],
          ['Legal name', k.legalName],
          [
            'PAN',
            k.panLast4
              ? `Ends in ${k.panLast4}, ${k.panVerified ? 'checked' : 'not checked automatically'}`
              : null,
          ],
          ['Bank account', k.bankLast4 ? `Ends in ${k.bankLast4}, ${k.bankIfsc ?? ''}` : null],
          [
            'FSSAI licence',
            k.fssaiNumber
              ? `${k.fssaiNumber}${k.fssaiValidUntil ? `, valid until ${day(k.fssaiValidUntil)}` : ''}`
              : 'Not given',
          ],
          ['Sent', when(k.submittedAt)],
          [
            'Reviewed',
            k.reviewedAt
              ? `${when(k.reviewedAt)}${k.reviewerName ? ` by ${k.reviewerName}` : ''}`
              : 'Not yet',
          ],
          !!k.rejectionReason && [
            k.refused ? 'Refused because' : 'Asked to correct',
            k.rejectionReason,
          ],
        ]}
      />
    </Card>
  );
}
