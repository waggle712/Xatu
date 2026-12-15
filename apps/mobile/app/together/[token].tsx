import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Share, View } from 'react-native';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { ErrorState, LoadingState } from '../../src/components/States';
import { Card, PageTitle, Tag } from '../../src/components/varor';
import { useSlotText } from '../../src/features/fulfilment/parts';
import {
  useActiveGroup,
  useCancelGroup,
  useGroup,
  useJoinGroup,
} from '../../src/features/groups/api';
import { errorMessage } from '../../src/lib/errors';

/**
 * Order Together (prompt 29): one group at one maker. Each member picks and pays for their own
 * items; the maker gets them together when the group closes. Nobody sees another member's order.
 */
export default function GroupScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { token } = useLocalSearchParams<{ token: string }>();
  const group = useGroup(token);
  const join = useJoinGroup(token);
  const cancel = useCancelGroup(token);
  const setActive = useActiveGroup((s) => s.set);
  const slotText = useSlotText();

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
  const open = g.status === 'open' && new Date(g.closesAt).getTime() > Date.now();
  const closes = slotText({ start: g.closesAt, end: g.closesAt }).split(',')[0];
  const closeTime = new Date(g.closesAt).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  });

  const shop = () => {
    setActive({
      id: g.id,
      token: g.token,
      title: g.title,
      shopHandle: g.shop.handle,
      shopName: g.shop.businessName,
      slot: g.pickupSlot,
    });
    router.push(`/s/${g.shop.handle}` as never);
  };
  const share = () =>
    void Share.share({
      message: t('group.shareMessage', {
        shop: g.shop.businessName,
        time: `${closes}, ${closeTime}`,
        url: g.shareUrl,
      }),
    });
  const confirmCancel = () =>
    Alert.alert(t('group.cancelTitle'), t('group.cancelBody'), [
      { text: t('group.keep'), style: 'cancel' },
      {
        text: t('group.cancel'),
        style: 'destructive',
        onPress: () =>
          cancel.mutate(undefined, {
            onError: (err) => Alert.alert(t('group.cancelFailed'), errorMessage(err, t)),
          }),
      },
    ]);

  return (
    <Screen>
      <BackButton />
      <PageTitle
        title={g.title ?? t('group.title')}
        subtitle={t('group.startedBy', { name: g.organiserName, shop: g.shop.businessName })}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        <Tag
          label={
            g.status === 'cancelled'
              ? t('group.status.cancelled')
              : open
                ? t('group.status.open')
                : t('group.status.closed')
          }
          tone={g.status === 'cancelled' ? 'warm' : open ? 'sage' : 'coral'}
        />
        <Tag label={t('group.members', { count: g.members, paid: g.paidMembers })} tone="coral" />
      </View>
      <Card tone="sage" style={{ gap: theme.space[1] }}>
        <Text variant="label">{t('group.pickup')}</Text>
        <Text variant="heading">{slotText(g.pickupSlot)}</Text>
        {open ? (
          <Text color="inkMuted">{t('group.closesAt', { time: `${closes}, ${closeTime}` })}</Text>
        ) : null}
      </Card>
      <Text color="inkMuted">{t('group.howItWorks')}</Text>

      {g.myOrderId ? (
        <Button
          label={t('group.myOrder')}
          variant="secondary"
          onPress={() => router.push(`/order/${g.myOrderId}` as never)}
        />
      ) : null}
      {open && !g.isMember ? (
        <Button
          label={t('group.join')}
          disabled={join.isPending}
          onPress={() =>
            join.mutate(undefined, {
              onError: (err) => Alert.alert(t('group.joinFailed'), errorMessage(err, t)),
            })
          }
        />
      ) : null}
      {open && g.isMember && !g.myOrderId ? (
        <Button label={t('group.chooseItems', { shop: g.shop.businessName })} onPress={shop} />
      ) : null}
      {open && g.isMember ? (
        <Button label={t('group.share')} variant="secondary" onPress={share} />
      ) : null}
      {open && g.isOrganiser ? (
        <Button
          label={t('group.cancel')}
          variant="tonal"
          disabled={cancel.isPending}
          onPress={confirmCancel}
        />
      ) : null}
    </Screen>
  );
}
