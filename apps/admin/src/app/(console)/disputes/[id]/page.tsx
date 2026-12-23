'use client';

import type { AdminDisputeView } from '@xatu/shared';
import { Gavel, MessageSquareOff } from 'lucide-react';
import Link from 'next/link';
import { use, useState } from 'react';
import { Evidence } from '@/components/evidence';
import { useCounts } from '@/components/shell/counts';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  Avatar,
  Button,
  Card,
  Empty,
  ErrorState,
  Facts,
  LinkButton,
  Loading,
  Notice,
  PageHeader,
  Status,
  Timeline,
  Who,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago, money, toPaise } from '@/lib/client/format';
import { DISPUTE_REASON } from '@/lib/client/labels';

export default function Dispute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const may = useMay();
  const { refresh } = useCounts();
  const { data: d, error, reload } = useData<AdminDisputeView>(`disputes/${id}`);
  const [deciding, setDeciding] = useState(false);
  useCrumb(d?.order.code);
  if (error || !d) {
    return (
      <div className="card">
        {error ? <ErrorState message={error} retry={reload} /> : <Loading tall />}
      </div>
    );
  }
  const open = ['awaiting_seller', 'under_review'].includes(d.status);
  return (
    <>
      <PageHeader
        title={DISPUTE_REASON[d.reason] ?? d.reason}
        lead={`Order ${d.order.code}, ${money(d.order.totalPaise)}`}
        badges={<Status kind="dispute" value={d.status} />}
        actions={
          <>
            <LinkButton href={`/orders/${d.orderId}`}>Open the order</LinkButton>
            {open && may('POST /admin/disputes/:id/decide') && (
              <Button variant="primary" icon={Gavel} onClick={() => setDeciding(true)}>
                Decide
              </Button>
            )}
          </>
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          <Card title="What the buyer says">
            <div className="stack">
              <p className="quote prose">{d.description}</p>
              {d.evidence.length > 0 ? (
                <Evidence photos={d.evidence} from="the buyer" />
              ) : (
                <p className="muted small">The buyer sent no photos.</p>
              )}
            </div>
          </Card>
          <Card title="What the maker says">
            {d.sellerResponse ? (
              <div className="stack">
                <p className="quote prose">{d.sellerResponse}</p>
                {d.sellerEvidence.length > 0 ? (
                  <Evidence photos={d.sellerEvidence} from="the maker" />
                ) : (
                  <p className="muted small">The maker sent no photos.</p>
                )}
              </div>
            ) : (
              <Empty icon={MessageSquareOff} title="No answer from the maker" small>
                {d.status === 'awaiting_seller'
                  ? `They have until ${when(d.respondBy)}. You can decide before that if the case is clear.`
                  : 'Their time to answer is over.'}
              </Empty>
            )}
          </Card>
          {!open && (
            <Card title="Decision">
              <Facts
                items={[
                  ['Result', <Status key="s" kind="dispute" value={d.status} />],
                  !!d.refundPaise && ['Refund to the buyer', money(d.refundPaise)],
                  ['Why', d.decision],
                  !!d.decidedAt && [
                    'Decided',
                    `${when(d.decidedAt)}${d.decidedByName ? ` by ${d.decidedByName}` : ''}`,
                  ],
                ]}
              />
            </Card>
          )}
        </div>
        <div className="stack loose side-col">
          <Card title="Buyer">
            {d.buyer.phone ? (
              <Who
                photo={<Avatar name={d.buyer.name ?? '?'} />}
                title={<Link href={`/users/${d.buyer.id}`}>{d.buyer.name ?? 'No name yet'}</Link>}
                sub={d.buyer.phone}
              />
            ) : (
              <p className="muted">Your role doesn’t show who the buyer is.</p>
            )}
          </Card>
          <Card title="Maker">
            <Who
              photo={<Avatar name={d.maker.businessName} src={d.maker.photoUrl} />}
              title={<Link href={`/sellers/${d.maker.id}`}>{d.maker.businessName}</Link>}
              sub={`@${d.maker.handle}`}
            />
          </Card>
          <Card title="Timeline">
            <Timeline
              items={[
                { key: 'open', title: 'Buyer opened the dispute', sub: when(d.createdAt) },
                d.sellerRespondedAt
                  ? { key: 'maker', title: 'Maker answered', sub: when(d.sellerRespondedAt) }
                  : {
                      key: 'maker',
                      title: 'Maker’s answer',
                      sub:
                        d.status === 'awaiting_seller'
                          ? `Due ${ago(d.respondBy)} (${when(d.respondBy)})`
                          : 'They did not answer',
                      state: d.status === 'awaiting_seller' ? 'now' : 'todo',
                    },
                open
                  ? {
                      key: 'staff',
                      title: 'Staff decide',
                      state: d.status === 'under_review' ? 'now' : 'todo',
                    }
                  : {
                      key: 'staff',
                      title: d.status === 'withdrawn' ? 'Buyer withdrew it' : 'Staff decided',
                      sub: d.decidedAt ? when(d.decidedAt) : undefined,
                    },
              ]}
            />
          </Card>
        </div>
      </div>
      {deciding && (
        <Decide
          dispute={d}
          onClose={() => setDeciding(false)}
          onDone={() => {
            reload();
            refresh();
          }}
        />
      )}
    </>
  );
}

function Decide(props: { dispute: AdminDisputeView; onClose: () => void; onDone: () => void }) {
  const { dispute: d } = props;
  const [decision, setDecision] = useState<'refund' | 'no_refund'>('refund');
  const [amount, setAmount] = useState('');
  return (
    <ConfirmAction
      title="Decide this dispute"
      lead="Both sides see the result. A refund goes back to the way the buyer paid and cannot be taken back."
      label={decision === 'refund' ? 'Refund the buyer' : 'Close with no refund'}
      danger={decision === 'refund'}
      path={`disputes/${d.id}/decide`}
      body={(reason) => {
        if (decision === 'no_refund') return { decision, reason };
        const paise = toPaise(amount);
        if (paise === null) return 'Enter the refund in rupees, for example 250 or 99.50.';
        if (paise > d.order.totalPaise) return `The order was ${money(d.order.totalPaise)}.`;
        return { decision, amountPaise: paise, reason };
      }}
      done={decision === 'refund' ? 'Decided: the buyer gets a refund' : 'Closed with no refund'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {!d.sellerResponse && d.status === 'awaiting_seller' && (
        <Notice tone="warn">
          The maker has not answered yet. Their time ends {ago(d.respondBy)}.
        </Notice>
      )}
      <fieldset className="choices">
        <legend>Decision</legend>
        <label className="choice">
          <input
            type="radio"
            name="decision"
            checked={decision === 'refund'}
            onChange={() => setDecision('refund')}
          />
          <span>
            Refund the buyer
            <small>All of it, or the part that is fair</small>
          </span>
        </label>
        <label className="choice">
          <input
            type="radio"
            name="decision"
            checked={decision === 'no_refund'}
            onChange={() => setDecision('no_refund')}
          />
          <span>
            No refund
            <small>The maker is paid as usual</small>
          </span>
        </label>
      </fieldset>
      {decision === 'refund' && (
        <>
          <label className="field">
            Amount
            <span className="input-money">
              <span aria-hidden>₹</span>
              <input
                className="input"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                aria-label="Refund in rupees"
              />
            </span>
          </label>
          <div>
            <Button size="sm" onClick={() => setAmount(String(d.order.totalPaise / 100))}>
              Use the full {money(d.order.totalPaise)}
            </Button>
          </div>
        </>
      )}
    </ConfirmAction>
  );
}
