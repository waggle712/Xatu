import type { AnalyticsEventName } from '@xatu/shared';

/**
 * The pilot launch dashboard in PostHog (prompt 30), as data: `scripts/posthog-dashboard.ts`
 * creates or updates it through the PostHog API. Event names are typed, so renaming an event
 * breaks the build here instead of silently emptying a chart.
 */
export const LAUNCH_DASHBOARD_NAME = 'Pilot launch';

/** The pilot funnel, in order, counted per person within 14 days. */
export const PILOT_FUNNEL: readonly AnalyticsEventName[] = [
  'buyer_signed_up',
  'product_viewed',
  'cart_item_added',
  'order_created',
  'payment_started',
  'order_paid',
  'order_delivered',
] as const;

/** A buyer in a week is a "repeat buyer" if they had a verified payment in an earlier week. */
const PAID: AnalyticsEventName = 'order_paid';
export const WEEKLY_REPEAT_BUYERS_HOGQL = `
WITH firsts AS (
  SELECT distinct_id, min(timestamp) AS first_paid
  FROM events
  WHERE event = '${PAID}'
  GROUP BY distinct_id
)
SELECT
  toStartOfWeek(e.timestamp, 1) AS week,
  uniq(e.distinct_id) AS buyers,
  uniqIf(e.distinct_id, f.first_paid < toStartOfWeek(e.timestamp, 1)) AS repeat_buyers,
  round(100 * repeat_buyers / buyers, 1) AS repeat_pct
FROM events e
JOIN firsts f ON e.distinct_id = f.distinct_id
WHERE e.event = '${PAID}' AND e.timestamp > now() - INTERVAL 12 WEEK
GROUP BY week
ORDER BY week`.trim();

type Insight = { name: string; description: string; query: Record<string, unknown> };

const series = (events: readonly AnalyticsEventName[]) =>
  events.map((event) => ({ kind: 'EventsNode', event, name: event }));

/** The insights on the dashboard, as PostHog query objects. */
export function launchInsights(): Insight[] {
  return [
    {
      name: 'Weekly repeat buyers',
      description:
        'Per ISO week: buyers with a verified payment, how many had paid in an earlier week, and the share. The pilot goal.',
      query: {
        kind: 'DataTableNode',
        source: { kind: 'HogQLQuery', query: WEEKLY_REPEAT_BUYERS_HOGQL },
      },
    },
    {
      name: 'Pilot funnel (14 days)',
      description: 'Sign-up to delivered order, per person, steps within 14 days. Last 30 days.',
      query: {
        kind: 'InsightVizNode',
        source: {
          kind: 'FunnelsQuery',
          series: series(PILOT_FUNNEL),
          funnelsFilter: { funnelWindowInterval: 14, funnelWindowIntervalUnit: 'day' },
          dateRange: { date_from: '-30d' },
        },
      },
    },
    {
      name: 'Paid orders per day',
      description:
        'Verified payments (webhook or server fetch), by day. A sudden drop: see the payment-outage runbook.',
      query: {
        kind: 'InsightVizNode',
        source: {
          kind: 'TrendsQuery',
          series: series(['order_paid']),
          interval: 'day',
          dateRange: { date_from: '-30d' },
        },
      },
    },
    {
      name: 'Supply: makers and listings',
      description: 'New makers and newly listed products per week.',
      query: {
        kind: 'InsightVizNode',
        source: {
          kind: 'TrendsQuery',
          series: series(['seller_signed_up', 'product_listed']),
          interval: 'week',
          dateRange: { date_from: '-90d' },
        },
      },
    },
    {
      name: 'Checkout problems',
      description: 'Orders refused or failed at checkout, by reason code.',
      query: {
        kind: 'InsightVizNode',
        source: {
          kind: 'TrendsQuery',
          series: series(['order_failed']),
          breakdownFilter: { breakdown: 'reason', breakdown_type: 'event' },
          interval: 'day',
          dateRange: { date_from: '-14d' },
        },
      },
    },
  ];
}
