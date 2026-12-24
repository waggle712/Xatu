'use client';

import type { CustomMetrics, FlagAdminView, GiftMetrics, GroupMetrics } from '@xatu/shared';
import { Gift, PencilRuler, UsersRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { useMay } from '@/components/staff-context';
import { BarList } from '@/components/ui/charts';
import {
  Badge,
  Card,
  Empty,
  ErrorState,
  LinkButton,
  Loading,
  PageHeader,
  Segment,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { count } from '@/lib/client/format';
import { FLAG_INFO } from '@/lib/client/labels';

const part = (n: number, of: number) => (of ? ` (${Math.round((n / of) * 100)}%)` : '');

/** Growth features (prompts 26–29): what people did with each one. */
export default function Growth() {
  const may = useMay();
  const [days, setDays] = useState<number>(30);
  const custom = useData<CustomMetrics>(`custom-requests/metrics?days=${days}`);
  const gifts = useData<GiftMetrics>(`gifts/metrics?days=${days}`);
  const groups = useData<GroupMetrics>(`group-orders/metrics?days=${days}`);
  const flags = useData<{ items: FlagAdminView[] }>(may('GET /admin/flags') ? 'flags' : null);
  const flag = (key: string) => flags.data?.items.find((f) => f.key === key);
  const c = custom.data;
  const g = gifts.data;
  const t = groups.data;
  return (
    <>
      <PageHeader
        title="Growth features"
        lead="How people use the features that bring them back. Real counts only."
        actions={
          <>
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
            <LinkButton href="/flags">Turn features on or off</LinkButton>
          </>
        }
      />
      <div className="grid cols-2">
        <Feature
          id="custom_requests"
          flag={flag('custom_requests')}
          load={custom}
          none={c?.requests === 0}
          empty="Nobody asked for a custom product"
          icon={PencilRuler}
          days={days}
        >
          {c && (
            <>
              <BarList
                rows={[
                  { key: 'r', name: 'Requests', value: c.requests, text: count(c.requests) },
                  {
                    key: 'q',
                    name: 'Got 2 or more quotes',
                    value: c.withTwoPlusQuotes,
                    text: count(c.withTwoPlusQuotes) + part(c.withTwoPlusQuotes, c.requests),
                  },
                  {
                    key: 'a',
                    name: 'A quote was accepted',
                    value: c.accepted,
                    text: count(c.accepted) + part(c.accepted, c.requests),
                  },
                  {
                    key: 'o',
                    name: 'Became an order',
                    value: c.ordered,
                    text: count(c.ordered) + part(c.ordered, c.requests),
                  },
                ]}
              />
              <p className="muted small">
                {Math.round(c.quoteToOrderRate * 1000) / 10}% of the requests that got a quote
                became an order.
              </p>
            </>
          )}
        </Feature>
        <Feature
          id="gifts"
          flag={flag('gifts')}
          load={gifts}
          none={g?.giftOrders === 0}
          empty="No paid gift orders"
          icon={Gift}
          days={days}
        >
          {g && (
            <BarList
              rows={[
                {
                  key: 'g',
                  name: 'Paid gift orders',
                  value: g.giftOrders,
                  text: count(g.giftOrders),
                },
                {
                  key: 'c',
                  name: 'The receiver chose a time',
                  value: g.confirmed,
                  text: count(g.confirmed) + part(g.confirmed, g.giftOrders),
                },
                {
                  key: 'v',
                  name: 'With a voice note',
                  value: g.withVoiceNote,
                  text: count(g.withVoiceNote) + part(g.withVoiceNote, g.giftOrders),
                },
                {
                  key: 'u',
                  name: 'Not claimed, so refunded',
                  value: g.unclaimed,
                  text: count(g.unclaimed) + part(g.unclaimed, g.giftOrders),
                },
                {
                  key: 's',
                  name: 'Receivers who joined later',
                  value: g.recipientsSignedUp,
                  text: count(g.recipientsSignedUp),
                },
              ]}
            />
          )}
        </Feature>
        <Feature
          id="group_orders"
          flag={flag('group_orders')}
          load={groups}
          none={t?.created === 0}
          empty="Nobody started a group order"
          icon={UsersRound}
          days={days}
        >
          {t && (
            <>
              <BarList
                rows={[
                  { key: 'c', name: 'Groups started', value: t.created, text: count(t.created) },
                  {
                    key: 's',
                    name: 'Sent to the maker',
                    value: t.closed,
                    text: count(t.closed) + part(t.closed, t.created),
                  },
                  {
                    key: 't',
                    name: 'Sent with 2 or more paid members',
                    value: t.closedWithTwoPlus,
                    text: count(t.closedWithTwoPlus) + part(t.closedWithTwoPlus, t.created),
                  },
                ]}
              />
              <p className="muted small">
                {t.averagePaidMembers} paid members in a group on average, {count(t.memberOrders)}{' '}
                orders in all.
              </p>
            </>
          )}
        </Feature>
      </div>
    </>
  );
}

function Feature(props: {
  id: string;
  flag: FlagAdminView | undefined;
  load: { data: unknown; error: string; reload: () => void };
  none: boolean | undefined;
  empty: string;
  icon: typeof Gift;
  days: number;
  children: ReactNode;
}) {
  const { flag, load } = props;
  const info = FLAG_INFO[props.id]!;
  return (
    <Card
      title={info.name}
      note={info.about}
      action={
        flag &&
        (flag.enabled ? (
          <Badge tone="good">
            {flag.rolloutPercent < 100 ? `On for ${flag.rolloutPercent}%` : 'On'}
          </Badge>
        ) : (
          <Badge>Off</Badge>
        ))
      }
    >
      {load.error ? (
        <ErrorState message={load.error} retry={load.reload} />
      ) : !load.data ? (
        <Loading rows={3} />
      ) : props.none ? (
        <Empty icon={props.icon} title={`${props.empty} in the last ${props.days} days`} small>
          {flag && !flag.enabled && 'The feature is off, so nobody can use it yet.'}
        </Empty>
      ) : (
        <div className="stack">{props.children}</div>
      )}
    </Card>
  );
}
