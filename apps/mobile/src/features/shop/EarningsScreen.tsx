import { APP_NAME } from '@xatu/config/brand';
import { formatPaise, type PayoutParts, type SellerPayout } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { EmptyState, ErrorState } from '../../components/States';
import {
  Band,
  Block,
  Divider,
  PageTitle,
  SectionTitle,
  Skeleton,
  Tag,
} from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { Bill } from '../orders/Bill';
import { useKyc } from '../trust/api';
import { useSellerEarnings } from './api';
import { MakerPage } from './MakerPage';

/** What the maker gets: never the buyers' total alone, always with every deduction shown. */
export function EarningsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const query = useSellerEarnings();
  const kyc = useKyc();
  const e = query.data;
  return (
    <MakerPage
      onRefresh={() => query.refetch()}
      header={() => (
        <View style={{ paddingVertical: theme.space[3] }}>
          <PageTitle title={t('earnings.title')} subtitle={t('earnings.subtitle')} />
        </View>
      )}
    >
      {() =>
        query.isPending ? (
          <Block>
            <Skeleton height={96} />
            <Skeleton height={160} />
          </Block>
        ) : !e ? (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        ) : (
          <>
            <Block tone="dark" style={{ gap: theme.space[1] }}>
              <Text color="onPlum">{t('earnings.toBePaid')}</Text>
              <Text variant="hero" color="onPlum">
                {formatPaise(e.waiting.netPaise + e.onTheWayPaise)}
              </Text>
              <Text variant="caption" color="onPlum">
                {t('earnings.paidSoFar', { amount: formatPaise(e.paidPaise) })}
              </Text>
            </Block>

            {e.payoutsPaused ? (
              <Block tone="rosy">
                <Text weight={600}>{t('earnings.paused')}</Text>
              </Block>
            ) : null}
            {kyc.data && kyc.data.status !== 'approved' ? (
              <Block>
                <Text>{t('earnings.kycNeeded')}</Text>
                <Button
                  variant="secondary"
                  label={t('v.trust.kyc.title')}
                  onPress={() => router.push('/shop/kyc' as never)}
                />
              </Block>
            ) : null}

            {e.waiting.orders > 0 ? (
              <Block>
                <View style={{ gap: 2 }}>
                  <Text variant="title" accessibilityRole="header">
                    {t('earnings.waitingTitle')}
                  </Text>
                  <Text color="inkMuted">{t('earnings.orders', { count: e.waiting.orders })}</Text>
                </View>
                <Parts parts={e.waiting} />
                <Text variant="caption" color="inkMuted">
                  {t('earnings.waitingHint')}
                </Text>
              </Block>
            ) : null}
            {e.underReviewOrders > 0 ? (
              <Block>
                <Text>{t('earnings.underReview', { count: e.underReviewOrders })}</Text>
              </Block>
            ) : null}

            {e.payouts.length === 0 ? (
              <EmptyState art="money" title={t('earnings.none')} body={t('earnings.noneBody')} />
            ) : (
              <Band style={{ paddingBottom: 0 }}>
                <View style={{ paddingHorizontal: theme.space[4] }}>
                  <SectionTitle title={t('earnings.payouts')} />
                </View>
                {e.payouts.map((p, i) => (
                  <Fragment key={p.id}>
                    {i > 0 ? <Divider /> : null}
                    <Payout payout={p} />
                  </Fragment>
                ))}
              </Band>
            )}
          </>
        )
      }
    </MakerPage>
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
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={t(open ? 'earnings.hideDetails' : 'earnings.showDetails')}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          padding: theme.space[4],
          backgroundColor: pressed ? theme.colors.surface : 'transparent',
        })}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{formatPaise(p.netPaise)}</Text>
          <Text variant="caption" color="inkMuted">
            {`${day}, ${t('earnings.orders', { count: p.orders })}`}
          </Text>
        </View>
        <Tag
          label={t(`earnings.status.${p.status}`)}
          tone={p.status === 'paid' ? 'sage' : 'warm'}
        />
        {open ? (
          <ChevronUp size={20} color={theme.colors.ink} />
        ) : (
          <ChevronDown size={20} color={theme.colors.inkMuted} />
        )}
      </Pressable>
      {open ? (
        <View
          style={{
            gap: theme.space[3],
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[4],
          }}
        >
          <Parts parts={p} />
          {p.reference ? (
            <Text variant="caption" color="inkMuted" selectable>
              {t('earnings.reference', { ref: p.reference })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Buyers paid, minus each deduction, equals what the maker gets. */
function Parts({ parts }: { parts: PayoutParts }) {
  const { t } = useTranslation();
  const less = (label: string, paise: number) => ({
    label,
    value: paise ? `− ${formatPaise(paise)}` : formatPaise(0),
  });
  return (
    <Bill
      rows={[
        { label: t('earnings.gross'), value: formatPaise(parts.grossPaise) },
        less(t('earnings.commission', { app: APP_NAME }), parts.commissionPaise),
        less(t('earnings.commissionGst'), parts.commissionGstPaise),
        less(t('earnings.tcs'), parts.tcsPaise),
        less(t('earnings.tds'), parts.tdsPaise),
      ]}
      total={{ label: t('earnings.net'), value: formatPaise(parts.netPaise) }}
    />
  );
}
