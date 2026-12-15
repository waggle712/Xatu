import { formatPaise, type OrderStatus } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, View } from 'react-native';
import { BackButton } from '../../../src/components/BackButton';
import { Screen } from '../../../src/components/Screen';
import { ErrorState, LoadingState } from '../../../src/components/States';
import { Card, PageTitle, SectionTitle } from '../../../src/components/varor';
import { OrderStatusPill } from '../../../src/features/orders/parts';
import { newKey } from '../../../src/features/customs/api';
import { useSlotText } from '../../../src/features/fulfilment/parts';
import {
  type GroupStep,
  useSellerGroup,
  useSellerGroupAct,
} from '../../../src/features/groups/api';
import { errorMessage } from '../../../src/lib/errors';

/**
 * Order Together (prompt 29), the maker's side: every paid member's order in one list, with
 * one tap to accept, start, or mark the whole group ready. Each member keeps their own code.
 */
export default function SellerGroupScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const group = useSellerGroup(id);
  const act = useSellerGroupAct(id);
  const slotText = useSlotText();
  const [key, setKey] = useState(newKey);

  if (group.isPending) {
    return (
      <Screen>
        <BackButton />
        <LoadingState />
      </Screen>
    );
  }
  if (group.isError) {
    return (
      <Screen>
        <BackButton />
        <ErrorState message={errorMessage(group.error, t)} onRetry={() => void group.refetch()} />
      </Screen>
    );
  }
  const g = group.data;
  const statuses = new Set(g.memberOrders.map((o) => o.status));
  const run = (step: GroupStep) =>
    act.mutate(
      { step, key },
      {
        onSuccess: () => setKey(newKey()),
        onError: (err) => Alert.alert(t('group.maker.failed'), errorMessage(err, t)),
      },
    );
  const reject = () =>
    Alert.alert(t('group.maker.rejectTitle'), t('group.maker.rejectBody'), [
      { text: t('group.keep'), style: 'cancel' },
      { text: t('group.maker.reject'), style: 'destructive', onPress: () => run('reject') },
    ]);

  return (
    <Screen>
      <BackButton />
      <PageTitle
        title={g.title ?? t('group.title')}
        subtitle={t('group.maker.summary', { count: g.orders, total: formatPaise(g.totalPaise) })}
      />
      <Card tone="sage" style={{ gap: theme.space[1] }}>
        <Text variant="label">{t('group.pickup')}</Text>
        <Text variant="heading">{slotText(g.pickupSlot)}</Text>
        <Text color="inkMuted">{t('group.maker.codes')}</Text>
      </Card>
      <SectionTitle title={t('group.maker.makeList')} />
      <Card style={{ gap: theme.space[2] }}>
        {g.items.map((i) => (
          <View
            key={`${i.title}-${i.label ?? ''}`}
            style={{ flexDirection: 'row', justifyContent: 'space-between' }}
          >
            <Text style={{ flex: 1 }}>{i.label ? `${i.title} · ${i.label}` : i.title}</Text>
            <Text variant="heading">× {i.quantity}</Text>
          </View>
        ))}
      </Card>

      {statuses.has('placed') ? (
        <>
          <Button
            label={t('group.maker.acceptAll')}
            disabled={act.isPending}
            onPress={() => run('accept')}
          />
          <Button
            label={t('group.maker.reject')}
            variant="secondary"
            disabled={act.isPending}
            onPress={reject}
          />
        </>
      ) : statuses.has('accepted') ? (
        <Button
          label={t('group.maker.startAll')}
          disabled={act.isPending}
          onPress={() => run('preparing')}
        />
      ) : statuses.has('preparing') ? (
        <Button
          label={t('group.maker.readyAll')}
          disabled={act.isPending}
          onPress={() => run('ready')}
        />
      ) : null}

      <SectionTitle title={t('group.maker.orders')} />
      {g.memberOrders.map((o) => (
        <Pressable
          key={o.id}
          accessibilityRole="button"
          onPress={() => router.push(`/shop/order/${o.id}` as never)}
          style={{ minHeight: 48 }}
        >
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <Text variant="heading" style={{ flex: 1 }}>
              #{o.code}
            </Text>
            <Text>{formatPaise(o.totalPaise)}</Text>
            <OrderStatusPill status={o.status as OrderStatus} seller />
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
