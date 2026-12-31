'use client';

import type { AdminKycItem } from '@xatu/shared';
import { BadgeCheck, Ban, FileWarning, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useCounts } from '@/components/shell/counts';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { useFilters, withQuery } from '@/components/ui/filters';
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
  Tabs,
} from '@/components/ui/primitives';
import { DETAIL_ID, showDetail } from '@/components/ui/show-detail';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago, day } from '@/lib/client/format';

/** What the maker must correct: starting points for the message, always edited by a person. */
const ASK = [
  'The name does not match the PAN. Please send your name exactly as on your PAN card.',
  'The bank details do not match your name. Please check the account number and IFSC.',
  'Please add your FSSAI licence or registration number: it is needed to sell food.',
];

const TABS = [
  ['', 'Waiting'],
  ['approved', 'Approved'],
  ['rejected', 'Sent back or refused'],
  ['expired', 'Expired'],
] as const;

export default function Kyc() {
  const { values: f, set } = useFilters(['status', 'shop']);
  const { counts, refresh } = useCounts();
  // Without a status the API returns everything a person must review, oldest first.
  const list = useList<AdminKycItem>(withQuery('kyc', { status: f.status }));
  const n = counts?.kyc;
  const picked = list.items.find((k) => k.sellerId === f.shop) ?? list.items[0];
  return (
    <>
      <PageHeader
        title="KYC verification"
        lead="Check who the maker is before they can be paid. Approving also opens a shop that is waiting for review."
      />
      <Tabs
        label="KYC state"
        value={f.status}
        onChange={(status) => set({ status, shop: '' })}
        tabs={TABS.map(([value, label]) => ({
          value: value as string,
          label,
          n: n ? (value ? (n[value] ?? 0) : (n.submitted ?? 0) + (n.in_review ?? 0)) : undefined,
        }))}
      />
      {list.state === 'error' ? (
        <div className="card">
          <ErrorState message={list.error} retry={list.reload} />
        </div>
      ) : list.state === 'loading' && list.items.length === 0 ? (
        <div className="card">
          <Loading />
        </div>
      ) : !picked ? (
        <div className="card">
          <Empty
            icon={BadgeCheck}
            title={f.status ? 'No makers in this state' : 'No one is waiting'}
          >
            {!f.status && 'New makers appear here as soon as they send their details.'}
          </Empty>
        </div>
      ) : (
        <div className="workspace">
          <div className="card queue" role="group" aria-label="Makers">
            {list.items.map((k) => (
              <button
                key={k.sellerId}
                type="button"
                className="queue-item"
                aria-current={k.sellerId === picked.sellerId}
                onClick={() => {
                  set({ shop: k.sellerId });
                  showDetail();
                }}
              >
                <Avatar name={k.shop.businessName} src={k.photoUrl} />
                <span className="grow">
                  <span className="strong clip" style={{ display: 'block' }}>
                    {k.shop.businessName}
                  </span>
                  <span className="muted small">
                    {k.submittedAt ? `Sent ${ago(k.submittedAt)}` : 'Nothing sent yet'}
                  </span>
                </span>
                <Status kind="kyc" value={k.refused ? 'refused' : k.status} />
              </button>
            ))}
          </div>
          <div className="detail" id={DETAIL_ID}>
            <Review
              key={picked.sellerId}
              item={picked}
              onDecided={() => {
                set({ shop: '' });
                list.reload();
                refresh();
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Review({ item: k, onDecided }: { item: AdminKycItem; onDecided: () => void }) {
  const may = useMay();
  const [open, setOpen] = useState<'approve' | 'reject' | 'refuse' | null>(null);
  const waiting = ['submitted', 'in_review'].includes(k.status);
  const missing = [
    !k.legalName && 'legal name',
    k.payoutDetailsRequired && !k.panLast4 && 'PAN',
    k.payoutDetailsRequired && !k.bankLast4 && 'bank account',
    k.fssaiRequired && !k.fssaiNumber && 'FSSAI licence',
  ].filter((m): m is string => !!m);
  return (
    <div className="stack loose">
      <Card
        title={
          <span className="who-cell">
            <Avatar name={k.shop.businessName} src={k.photoUrl} lg />
            <span>
              <span className="t">{k.shop.businessName}</span>
              <span className="s">
                {[`@${k.shop.handle}`, k.categoryName, k.areaName ?? k.shop.city]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </span>
          </span>
        }
        action={
          <LinkButton size="sm" href={`/sellers/${k.sellerId}`}>
            Open the shop
          </LinkButton>
        }
      >
        <div className="stack">
          {missing.length > 0 && waiting && (
            <Notice tone="warn">Missing: {missing.join(', ')}.</Notice>
          )}
          <Facts
            items={[
              ['KYC', <Status key="k" kind="kyc" value={k.refused ? 'refused' : k.status} />],
              ['Shop', <Status key="s" kind="seller" value={k.shopStatus} />],
              ['Owner', k.ownerName],
              ['Legal name', k.legalName],
              [
                'PAN',
                k.panLast4
                  ? `Ends in ${k.panLast4}, ${k.panVerified ? 'checked' : 'not checked automatically'}`
                  : null,
              ],
              [
                'Bank account',
                k.bankLast4 ? `Ends in ${k.bankLast4}, IFSC ${k.bankIfsc ?? 'not given'}` : null,
              ],
              [
                'FSSAI licence',
                k.fssaiNumber
                  ? `${k.fssaiNumber}${k.fssaiValidUntil ? `, valid until ${day(k.fssaiValidUntil)}` : ''}`
                  : k.fssaiRequired
                    ? 'Needed for food, not given'
                    : 'Not needed for this shop',
              ],
              ['Sent', k.submittedAt ? when(k.submittedAt) : 'Not yet'],
              !!k.rejectionReason && [
                k.refused ? 'Refused because' : 'Asked to correct',
                k.rejectionReason,
              ],
            ]}
          />
          {waiting && may('POST /admin/kyc/:sellerId/decide') && (
            <div className="row">
              <Button variant="primary" icon={BadgeCheck} onClick={() => setOpen('approve')}>
                Approve
              </Button>
              <Button icon={Undo2} onClick={() => setOpen('reject')}>
                Ask for a correction
              </Button>
              <Button variant="danger" icon={Ban} onClick={() => setOpen('refuse')}>
                Refuse
              </Button>
            </div>
          )}
        </div>
      </Card>
      <Card title="Documents">
        <Empty icon={FileWarning} title="There are no documents to preview" small>
          Makers type their details in the app. Only the last 4 characters of the PAN and bank
          account are kept, and no pictures are collected. Until a KYC provider is connected, check
          the full details with the maker by phone.
        </Empty>
      </Card>
      {open === 'approve' && (
        <ConfirmAction
          title={`Approve ${k.shop.businessName}?`}
          lead="The maker becomes a verified maker and can be paid. If the shop is waiting for review, it opens now."
          label="Approve KYC"
          path={`kyc/${k.sellerId}/decide`}
          reasonLabel="What you checked"
          body={(note) => ({ decision: 'approve', note })}
          done={`${k.shop.businessName} is approved`}
          onClose={() => setOpen(null)}
          onDone={onDecided}
        >
          {missing.length > 0 && (
            <Notice tone="warn">
              Still missing: {missing.join(', ')}. Approve only if that is right.
            </Notice>
          )}
        </ConfirmAction>
      )}
      {open === 'reject' && <SendBack item={k} onClose={() => setOpen(null)} onDone={onDecided} />}
      {open === 'refuse' && (
        <ConfirmAction
          title={`Refuse ${k.shop.businessName}?`}
          lead="Use this when the shop can't be on the marketplace. For something the maker can fix, ask for a correction instead."
          label="Refuse this shop"
          danger
          path={`kyc/${k.sellerId}/decide`}
          reasonLabel="Message to the maker"
          reasonHint="The maker reads this in the app. It is also kept in the audit log."
          body={(reason) => ({ decision: 'refuse', reason })}
          done="Refused. The maker is told why."
          onClose={() => setOpen(null)}
          onDone={onDecided}
        />
      )}
    </div>
  );
}

function SendBack(props: { item: AdminKycItem; onClose: () => void; onDone: () => void }) {
  return (
    <ConfirmAction
      title="Ask for a correction"
      lead="The details go back to the maker with your message. They can correct them and send again."
      label="Send back to the maker"
      path={`kyc/${props.item.sellerId}/decide`}
      reasonLabel="Message to the maker"
      reasonHint="The maker reads this in the app. It is also kept in the audit log."
      reasonIdeas={ASK}
      body={(reason) => ({ decision: 'reject', reason })}
      done="Sent back to the maker"
      onClose={props.onClose}
      onDone={props.onDone}
    />
  );
}
