import { APP_NAME } from '@xatu/config/brand';
import { formatPaise, type PayoutParts, type SellerPayout } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { Screen } from '../../components/Screen';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { Card, Divider, PageTitle, Tag } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useKyc } from '../trust/api';
import { useSellerEarnings } from './api';

/** What the maker gets: never the buyers' total alone, always with every deduction shown. */
export function EarningsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const query = useSellerEarnings();
  const kyc = useKyc();
  const e = query.data;
  return (
    <Screen edges={['top', 'bottom']}>
      <BackButton />
      <PageTitle title={t('earnings.title')} subtitle={t('earnings.subtitle')} />
      {query.isPending ? (
        <LoadingState />
      ) : !e ? (
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Card tone="sage" style={{ gap: theme.space[1] }}>
            <Text variant="label">{t('earnings.toBePaid')}</Text>
            <Text variant="display">{formatPaise(e.waiting.netPaise + e.onTheWayPaise)}</Text>
            <Text variant="caption" color="inkMuted">
              {t('earnings.paidSoFar', { amount: formatPaise(e.paidPaise) })}
            </Text>
          </Card>

          {e.payoutsPaused ? (
            <Card tone="coral">
              <Text variant="label">{t('earnings.paused')}</Text>
            </Card>
          ) : null}
          {kyc.data && kyc.data.status !== 'approved' ? (
            <Card tone="warm">
              <Text>{t('earnings.kycNeeded')}</Text>
              <Button
                variant="secondary"
                label={t('v.trust.kyc.title')}
                onPress={() => router.push('/shop/kyc' as never)}
              />
            </Card>
          ) : null}

          {e.waiting.orders > 0 ? (
            <Card>
              <View style={{ gap: 2 }}>
                <Text variant="title" accessibilityRole="header">
                  {t('earnings.waitingTitle')}
                </Text>
                <Text variant="caption" color="inkMuted">
                  {t('earnings.orders', { count: e.waiting.orders })} · {t('earnings.waitingHint')}
                </Text>
              </View>
              <Parts parts={e.waiting} />
            </Card>
          ) : null}
          {e.underReviewOrders > 0 ? (
            <Text color="inkMuted">
              {t('earnings.underReview', { count: e.underReviewOrders })}
            </Text>
          ) : null}

          <Text variant="title" accessibilityRole="header">
            {t('earnings.payouts')}
          </Text>
          {e.payouts.length === 0 ? (
            <EmptyState title={t('earnings.none')} body={t('earnings.noneBody')} />
          ) : (
            e.payouts.map((p) => <Payout key={p.id} payout={p} />)
          )}
        </>
      )}
    </Screen>
  );
}

function Payout({ payout: p }: { payout: SellerPayout }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const day = new Date(`${p.day}T12:00:00Z`).toLocaleDateString(
    i18n.language === 'ta' ? 'ta-IN' : 'en-IN',
    { day: 'numeric', month: 'short', year: 'numeric' },
  );
  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
        <View style={{ flex: 1, minWidth: 140, gap: 2 }}>
          <Text variant="title">{formatPaise(p.netPaise)}</Text>
          <Text variant="caption" color="inkMuted">
            {day} · {t('earnings.orders', { count: p.orders })}
          </Text>
        </View>
        <Tag
          label={t(`earnings.status.${p.status}`)}
          tone={p.status === 'paid' ? 'sage' : 'warm'}
        />
      </View>
      {p.reference ? (
        <Text variant="caption" color="inkMuted" selectable>
          {t('earnings.reference', { ref: p.reference })}
        </Text>
      ) : null}
      {open ? <Parts parts={p} /> : null}
      <Button
        variant="secondary"
        label={t(open ? 'earnings.hideDetails' : 'earnings.showDetails')}
        onPress={() => setOpen(!open)}
      />
    </Card>
  );
}

/** Buyers paid, minus each deduction, equals what the maker gets. */
function Parts({ parts }: { parts: PayoutParts }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const less = [
    [t('earnings.commission', { app: APP_NAME }), parts.commissionPaise],
    [t('earnings.commissionGst'), parts.commissionGstPaise],
    [t('earnings.tcs'), parts.tcsPaise],
    [t('earnings.tds'), parts.tdsPaise],
  ] as const;
  return (
    <View style={{ gap: theme.space[2] }}>
      <Line label={t('earnings.gross')} value={formatPaise(parts.grossPaise)} />
      {less.map(([label, paise]) => (
        <Line
          key={label}
          label={label}
          value={paise ? `− ${formatPaise(paise)}` : formatPaise(0)}
        />
      ))}
      <Divider />
      <Line label={t('earnings.net')} value={formatPaise(parts.netPaise)} strong />
    </View>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[3] }}
    >
      <Text variant={strong ? 'label' : 'body'} style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant={strong ? 'label' : 'body'}>{value}</Text>
    </View>
  );
}
