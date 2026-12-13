'use client';

import { useState } from 'react';
import { ActionForm } from '@/components/action-form';
import { ListView } from '@/components/list-view';
import { useMay } from '@/components/staff-context';
import { StatusFilter } from '@/components/status-filter';
import { useList } from '@/components/use-list';
import { apiGet, rupees, when } from '@/lib/client/api';

interface SellerRow {
  id: string;
  handle: string;
  businessName: string;
  city: string | null;
  status: string;
  verificationStatus: string;
  payoutsHeldAt: string | null;
  payoutsHeldReason: string | null;
}
interface OpenOrder {
  id: string;
  code: string;
  status: string;
  totalPaise: number;
  createdAt: string;
}
interface Outcome {
  orderId: string;
  from: string;
  outcome: string;
}

const STATUSES = ['draft', 'kyc_pending', 'active', 'paused', 'suspended'] as const;

export default function Sellers() {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (search) params.set('q', search);
  const list = useList<SellerRow>(`sellers${params.size ? `?${params}` : ''}`);
  return (
    <>
      <h1>Sellers</h1>
      <form
        className="row card"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <StatusFilter label="Status" value={status} options={STATUSES} onChange={setStatus} />
        <label>
          Handle or shop name
          <input value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="primary">Search</button>
      </form>
      <ListView
        {...list}
        rowKey={(s) => s.id}
        empty="No sellers match."
        columns={[
          {
            label: 'Shop',
            cell: (s) => (
              <>
                {s.businessName}
                <br />
                <span className="muted">
                  @{s.handle} · {s.city ?? '—'}
                </span>
              </>
            ),
          },
          {
            label: 'Status',
            cell: (s) => <span className="badge">{s.status.replace('_', ' ')}</span>,
          },
          { label: 'KYC', cell: (s) => s.verificationStatus },
          {
            label: 'Payouts',
            cell: (s) => (s.payoutsHeldAt ? <span className="error">On hold</span> : 'Normal'),
          },
          {
            label: '',
            cell: (s) => (
              <button
                onClick={() => setOpen(open === s.id ? null : s.id)}
                aria-expanded={open === s.id}
              >
                {open === s.id ? 'Close' : 'Manage'}
              </button>
            ),
          },
        ]}
        expanded={(s) =>
          open === s.id ? <SellerPanel seller={s} onChanged={list.reload} /> : null
        }
      />
    </>
  );
}

function SellerPanel({ seller, onChanged }: { seller: SellerRow; onChanged: () => void }) {
  const may = useMay();
  const [orders, setOrders] = useState<OpenOrder[] | null>(null);
  const [choice, setChoice] = useState<Record<string, 'refund' | 'complete'>>({});
  const [result, setResult] = useState<Outcome[] | null>(null);
  const [error, setError] = useState('');

  async function loadOrders() {
    setError('');
    try {
      const r = await apiGet<{ items: OpenOrder[] }>(`sellers/${seller.id}/open-orders`);
      setOrders(r.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load.');
    }
  }

  const chooser = orders && orders.length > 0 && (
    <fieldset className="stack">
      <legend>Open orders: what happens to each</legend>
      {orders.map((o) => (
        <div key={o.id} className="row">
          <span>
            <strong>{o.code}</strong> · {o.status.replaceAll('_', ' ')} · {rupees(o.totalPaise)} ·{' '}
            {when(o.createdAt)}
          </span>
          {o.status === 'awaiting_payment' ? (
            <span className="muted">Unpaid: expires now</span>
          ) : o.status === 'in_dispute' ? (
            <span className="muted">Stays in the dispute</span>
          ) : (
            <select
              aria-label={`Choice for ${o.code}`}
              value={choice[o.id] ?? 'refund'}
              onChange={(e) =>
                setChoice({ ...choice, [o.id]: e.target.value as 'refund' | 'complete' })
              }
            >
              <option value="refund">Cancel and refund in full</option>
              <option value="complete">Let it complete</option>
            </select>
          )}
        </div>
      ))}
    </fieldset>
  );

  const chosen = () => Object.entries(choice).map(([orderId, action]) => ({ orderId, action }));

  return (
    <div className="stack">
      {seller.payoutsHeldAt && (
        <p>
          Payouts on hold since {when(seller.payoutsHeldAt)}: {seller.payoutsHeldReason}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="card" role="status">
          <strong>Orders</strong>
          {result.length === 0 && <p className="muted">There were no open orders.</p>}
          <ul>
            {result.map((r) => (
              <li key={r.orderId} className={r.outcome === 'failed' ? 'error' : undefined}>
                {r.orderId.slice(0, 8)}: {r.from.replaceAll('_', ' ')} →{' '}
                {r.outcome.replaceAll('_', ' ')}
              </li>
            ))}
          </ul>
          {result.some((r) => r.outcome === 'failed') && (
            <p className="error">Some orders failed. Load the open orders and close them again.</p>
          )}
        </div>
      )}

      {seller.status !== 'suspended' && may('POST /admin/sellers/:id/suspend') && (
        <div className="card stack">
          <h2>Suspend this seller</h2>
          <p className="muted">
            The shop and its listings are hidden at once and payouts are held. Choose what happens
            to each open order (default: cancel and refund in full).
          </p>
          {!orders ? (
            <button onClick={() => void loadOrders()}>Load open orders</button>
          ) : (
            orders.length === 0 && <p>No open orders.</p>
          )}
          {orders && (
            <ActionForm<{ orders: Outcome[] }>
              label="Suspend seller"
              danger
              path={`sellers/${seller.id}/suspend`}
              body={(reason) => ({ reason, orders: chosen() })}
              onDone={(r) => {
                setResult(r.orders);
                onChanged();
              }}
            >
              {chooser}
            </ActionForm>
          )}
        </div>
      )}

      {seller.status === 'suspended' && may('POST /admin/sellers/:id/close-orders') && (
        <div className="card stack">
          <h2>Open orders of this suspended seller</h2>
          {!orders ? (
            <button onClick={() => void loadOrders()}>Load open orders</button>
          ) : (
            orders.length === 0 && <p>No open orders.</p>
          )}
          {orders && orders.length > 0 && (
            <ActionForm<{ orders: Outcome[] }>
              label="Apply these choices"
              path={`sellers/${seller.id}/close-orders`}
              body={(reason) => ({
                reason,
                orders: orders.map((o) => ({ orderId: o.id, action: choice[o.id] ?? 'refund' })),
              })}
              onDone={(r) => {
                setResult(r.orders);
                void loadOrders();
              }}
            >
              {chooser}
            </ActionForm>
          )}
        </div>
      )}

      {seller.status === 'suspended' && may('POST /admin/sellers/:id/reinstate') && (
        <div className="card stack">
          <h2>Reinstate</h2>
          <p className="muted">
            The shop comes back paused; the maker reopens it. Payouts stay on hold until released.
          </p>
          <ActionForm
            label="Reinstate seller"
            path={`sellers/${seller.id}/reinstate`}
            body={(reason) => ({ reason })}
            onDone={onChanged}
          />
        </div>
      )}

      {may('POST /admin/sellers/:id/payout-hold') &&
        (seller.status !== 'suspended' || !seller.payoutsHeldAt) && (
          <div className="card stack">
            <h2>{seller.payoutsHeldAt ? 'Release payouts' : 'Hold payouts'}</h2>
            <ActionForm
              label={seller.payoutsHeldAt ? 'Release payouts' : 'Hold payouts'}
              danger={!seller.payoutsHeldAt}
              path={`sellers/${seller.id}/payout-hold`}
              body={(reason) => ({ held: !seller.payoutsHeldAt, reason })}
              onDone={onChanged}
            />
          </div>
        )}
    </div>
  );
}
