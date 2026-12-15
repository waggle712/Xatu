'use client';

import { useEffect, useState } from 'react';
import type { CustomMetrics, GiftMetrics, GroupMetrics } from '@xatu/shared';
import { apiGet } from '@/lib/client/api';

const DAYS = [7, 30, 90] as const;

/** Growth features (prompts 26–29): how each one is doing. */
export default function Growth() {
  const [days, setDays] = useState<(typeof DAYS)[number]>(30);
  const [custom, setCustom] = useState<CustomMetrics | null>(null);
  const [gifts, setGifts] = useState<GiftMetrics | null>(null);
  const [groups, setGroups] = useState<GroupMetrics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setCustom(null);
    setError('');
    setGifts(null);
    setGroups(null);
    apiGet<GroupMetrics>(`group-orders/metrics?days=${days}`)
      .then(setGroups)
      .catch(() => undefined);
    apiGet<GiftMetrics>(`gifts/metrics?days=${days}`)
      .then(setGifts)
      .catch(() => undefined);
    apiGet<CustomMetrics>(`custom-requests/metrics?days=${days}`)
      .then(setCustom)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, [days]);

  return (
    <>
      <h1>Growth features</h1>
      <p className="muted">
        Counts for requests made in the last {days} days. Each feature is off until it is turned on
        under Features and kill switches.
      </p>
      <div className="row">
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            className={d === days ? 'primary' : undefined}
            onClick={() => setDays(d)}
          >
            {d} days
          </button>
        ))}
      </div>
      <section className="card stack">
        <h2>Request a Custom</h2>
        {error ? (
          <p role="alert">{error}</p>
        ) : !custom ? (
          <p className="muted">Loading…</p>
        ) : custom.requests === 0 ? (
          <p className="muted">No requests yet.</p>
        ) : (
          <table>
            <tbody>
              <tr>
                <th scope="row">Requests</th>
                <td>{custom.requests}</td>
              </tr>
              <tr>
                <th scope="row">With 2 or more quotes</th>
                <td>
                  {custom.withTwoPlusQuotes} (
                  {Math.round((custom.withTwoPlusQuotes / custom.requests) * 100)}%)
                </td>
              </tr>
              <tr>
                <th scope="row">Quote accepted</th>
                <td>{custom.accepted}</td>
              </tr>
              <tr>
                <th scope="row">Became an order</th>
                <td>{custom.ordered}</td>
              </tr>
              <tr>
                <th scope="row">Quote-to-order rate</th>
                <td>
                  {Math.round(custom.quoteToOrderRate * 1000) / 10}% of requests that got a quote
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </section>
      <section className="card stack">
        <h2>Gift in Trichy</h2>
        {!gifts ? (
          <p className="muted">Loading…</p>
        ) : gifts.giftOrders === 0 ? (
          <p className="muted">No paid gift orders yet.</p>
        ) : (
          <table>
            <tbody>
              <tr>
                <th scope="row">Paid gift orders</th>
                <td>{gifts.giftOrders}</td>
              </tr>
              <tr>
                <th scope="row">Recipient chose a time</th>
                <td>{gifts.confirmed}</td>
              </tr>
              <tr>
                <th scope="row">Not claimed (refunded)</th>
                <td>{gifts.unclaimed}</td>
              </tr>
              <tr>
                <th scope="row">With a voice note</th>
                <td>{gifts.withVoiceNote}</td>
              </tr>
              <tr>
                <th scope="row">Recipients who signed up later</th>
                <td>{gifts.recipientsSignedUp}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>
      <section className="card stack">
        <h2>Order Together</h2>
        {!groups ? (
          <p className="muted">Loading…</p>
        ) : groups.created === 0 ? (
          <p className="muted">No group orders yet.</p>
        ) : (
          <table>
            <tbody>
              <tr>
                <th scope="row">Groups started</th>
                <td>{groups.created}</td>
              </tr>
              <tr>
                <th scope="row">Closed and sent to the maker</th>
                <td>{groups.closed}</td>
              </tr>
              <tr>
                <th scope="row">Closed with 2 or more paid members</th>
                <td>{groups.closedWithTwoPlus}</td>
              </tr>
              <tr>
                <th scope="row">Paid members per closed group (average)</th>
                <td>{groups.averagePaidMembers}</td>
              </tr>
              <tr>
                <th scope="row">Member orders in closed groups</th>
                <td>{groups.memberOrders}</td>
              </tr>
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
