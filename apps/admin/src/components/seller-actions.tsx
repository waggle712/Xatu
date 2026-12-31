'use client';

import type { AdminSellerDetail } from '@xatu/shared';
import { Ban, HandCoins, ListChecks, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiGet, when } from '@/lib/client/api';
import { money, plural } from '@/lib/client/format';
import { useMay } from './staff-context';
import { ConfirmAction } from './ui/confirm';
import { Modal } from './ui/dialog';
import { Button, ErrorState, Loading, Notice, Status } from './ui/primitives';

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
type Choice = 'refund' | 'complete';
type Open = 'suspend' | 'close' | 'reinstate' | 'payouts';

const OUTCOME: Record<string, string> = {
  refunded: 'cancelled and refunded',
  left_to_complete: 'left to complete',
  already_closed: 'already closed',
  expired: 'expired (it was unpaid)',
  in_dispute: 'left in the dispute',
  failed: 'failed',
};

/** Suspend or reinstate a shop, settle its open orders, hold or release its payouts. */
export function SellerActions(props: { seller: AdminSellerDetail; onChanged: () => void }) {
  const { seller, onChanged } = props;
  const may = useMay();
  const [open, setOpen] = useState<Open | null>(null);
  const [result, setResult] = useState<{ orders: Outcome[]; codes: Record<string, string> } | null>(
    null,
  );
  const suspended = seller.status === 'suspended';
  const held = !!seller.payoutsHeldAt;
  const close = () => setOpen(null);
  return (
    <>
      <div className="row tight">
        {may('POST /admin/sellers/:id/payout-hold') && (!suspended || !held) && (
          <Button icon={HandCoins} onClick={() => setOpen('payouts')}>
            {held ? 'Release payouts' : 'Hold payouts'}
          </Button>
        )}
        {suspended && may('POST /admin/sellers/:id/close-orders') && (
          <Button icon={ListChecks} onClick={() => setOpen('close')}>
            Settle open orders
          </Button>
        )}
        {suspended && may('POST /admin/sellers/:id/reinstate') && (
          <Button icon={RotateCcw} variant="primary" onClick={() => setOpen('reinstate')}>
            Reinstate
          </Button>
        )}
        {!suspended && may('POST /admin/sellers/:id/suspend') && (
          <Button icon={Ban} variant="danger" onClick={() => setOpen('suspend')}>
            Suspend shop
          </Button>
        )}
      </div>

      {open === 'payouts' && (
        <ConfirmAction
          title={
            held
              ? `Release payouts to ${seller.businessName}?`
              : `Hold payouts to ${seller.businessName}?`
          }
          lead={
            held
              ? 'The next payouts are made as usual.'
              : 'The shop stays open, but the maker is not paid until you release it.'
          }
          label={held ? 'Release payouts' : 'Hold payouts'}
          danger={!held}
          path={`sellers/${seller.id}/payout-hold`}
          body={(reason) => ({ held: !held, reason })}
          done={held ? 'Payouts released' : 'Payouts are on hold'}
          onClose={close}
          onDone={onChanged}
        />
      )}
      {open === 'reinstate' && (
        <ConfirmAction
          title={`Reinstate ${seller.businessName}?`}
          lead="The shop comes back paused; the maker reopens it. Payouts stay on hold until released."
          label="Reinstate shop"
          path={`sellers/${seller.id}/reinstate`}
          body={(reason) => ({ reason })}
          done="Shop reinstated. The maker can reopen it now."
          onClose={close}
          onDone={onChanged}
        />
      )}
      {(open === 'suspend' || open === 'close') && (
        <OrdersAction
          seller={seller}
          mode={open}
          onClose={close}
          onDone={(orders, codes) => {
            setResult({ orders, codes });
            onChanged();
          }}
        />
      )}
      {result && (
        <Modal title="What happened to the open orders" onClose={() => setResult(null)}>
          <div className="stack">
            {result.orders.length === 0 && <p>There were no open orders.</p>}
            <ul className="stack tight">
              {result.orders.map((r) => (
                <li key={r.orderId} className={r.outcome === 'failed' ? 'error' : undefined}>
                  <strong>{result.codes[r.orderId] ?? r.orderId.slice(0, 8)}</strong>:{' '}
                  {OUTCOME[r.outcome] ?? r.outcome.replaceAll('_', ' ')}
                </li>
              ))}
            </ul>
            {result.orders.some((r) => r.outcome === 'failed') && (
              <Notice tone="bad">
                Some orders failed. Choose “Settle open orders” to try them again.
              </Notice>
            )}
            <div className="modal-actions">
              <Button variant="primary" onClick={() => setResult(null)}>
                Done
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Suspending needs a decision for each open order, so the orders are read first. */
function OrdersAction(props: {
  seller: AdminSellerDetail;
  mode: 'suspend' | 'close';
  onClose: () => void;
  onDone: (orders: Outcome[], codes: Record<string, string>) => void;
}) {
  const { seller, mode } = props;
  const [orders, setOrders] = useState<OpenOrder[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<Record<string, Choice>>({});
  useEffect(() => {
    setError('');
    apiGet<{ items: OpenOrder[] }>(`sellers/${seller.id}/open-orders`)
      .then((r) => setOrders(r.items))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, [seller.id, attempt]);

  const title = mode === 'suspend' ? `Suspend ${seller.businessName}?` : 'Settle the open orders';
  if (!orders || (mode === 'close' && orders.length === 0)) {
    return (
      <Modal title={title} onClose={props.onClose}>
        {error ? (
          <ErrorState message={error} retry={() => setAttempt(attempt + 1)} />
        ) : orders ? (
          <p>This shop has no open orders.</p>
        ) : (
          <Loading rows={3} />
        )}
      </Modal>
    );
  }
  return (
    <ConfirmAction<{ orders: Outcome[] }>
      title={title}
      lead={
        mode === 'suspend'
          ? 'The shop and its products are hidden at once and payouts are held.'
          : 'Choose what happens to each order.'
      }
      label={mode === 'suspend' ? 'Suspend shop' : 'Apply these choices'}
      danger={mode === 'suspend'}
      {...(mode === 'suspend' && {
        reasonLabel: 'Message to the maker',
        reasonHint: 'The maker reads this in the app. Never name who complained.',
      })}
      path={`sellers/${seller.id}/${mode === 'suspend' ? 'suspend' : 'close-orders'}`}
      body={(reason) => ({
        reason,
        orders:
          mode === 'suspend'
            ? Object.entries(choice).map(([orderId, action]) => ({ orderId, action }))
            : orders.map((o) => ({ orderId: o.id, action: choice[o.id] ?? 'refund' })),
      })}
      done={mode === 'suspend' ? 'Shop suspended' : 'Orders settled'}
      onClose={props.onClose}
      onDone={(r) => props.onDone(r.orders, Object.fromEntries(orders.map((o) => [o.id, o.code])))}
    >
      {orders.length === 0 ? (
        <Notice>This shop has no open orders.</Notice>
      ) : (
        <fieldset className="choices">
          <legend>{plural(orders.length, 'open order')}: what happens to each</legend>
          {orders.map((o) => (
            <div key={o.id} className="between" style={{ flexWrap: 'wrap' }}>
              <div>
                <div className="strong">
                  {o.code}, {money(o.totalPaise)}
                </div>
                <div className="muted small">{when(o.createdAt)}</div>
                <Status kind="order" value={o.status} />
              </div>
              {o.status === 'awaiting_payment' ? (
                <span className="muted small">Unpaid: it expires now</span>
              ) : o.status === 'in_dispute' ? (
                <span className="muted small">Stays in the dispute</span>
              ) : (
                <select
                  className="input"
                  style={{ width: '15rem' }}
                  aria-label={`What happens to ${o.code}`}
                  value={choice[o.id] ?? 'refund'}
                  onChange={(e) => setChoice({ ...choice, [o.id]: e.target.value as Choice })}
                >
                  <option value="refund">Cancel and refund in full</option>
                  <option value="complete">Let it complete</option>
                </select>
              )}
            </div>
          ))}
        </fieldset>
      )}
    </ConfirmAction>
  );
}
