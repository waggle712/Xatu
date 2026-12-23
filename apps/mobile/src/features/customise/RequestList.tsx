import { formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { RefreshControl, View } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { Screen } from '../../components/Screen';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { Card, PageTitle } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { type Side, useCustomisations } from './api';
import { CustomiseStatusTag, useTitle } from './parts';

/** The buyer's or the maker's custom requests, newest first. */
export function RequestList({ side }: { side: Side }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const titleOf = useTitle();
  const list = useCustomisations(side);
  const pull = useRefreshByUser(list.refetch);
  const ns = side === 'maker' ? 'customise.maker' : 'customise.mine';
  const open = (id: string) =>
    router.push(`${side === 'maker' ? '/shop' : ''}/customisation/${id}` as never);
  return (
    <Screen refreshControl={<RefreshControl {...pull} />}>
      <BackButton />
      <PageTitle title={t(`${ns}.title`)} subtitle={t(`${ns}.subtitle`)} />
      {list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState
          title={t(`${ns}.none`)}
          body={t(`${ns}.noneBody`)}
          action={
            side === 'buyer' ? (
              <Button
                label={t('customise.mine.browse')}
                onPress={() => router.push('/discover' as never)}
              />
            ) : undefined
          }
        />
      ) : (
        list.data.map((r) => {
          const title = titleOf(r.product);
          const price = formatPaise(r.offer?.pricePaise ?? r.estimatePaise);
          return (
            <Card
              key={r.id}
              onPress={() => open(r.id)}
              accessibilityLabel={`${title}, ${price}, ${t(
                `customise.${side === 'maker' ? 'makerStatus' : 'status'}.${r.status}`,
              )}`}
              style={{ flexDirection: 'row', gap: theme.space[3] }}
            >
              <View style={{ width: 64 }}>
                <XImage
                  image={r.product.photo}
                  aspectRatio={1}
                  borderRadius={theme.radius.sm}
                  accessibilityLabel=""
                />
              </View>
              <View style={{ flex: 1, gap: theme.space[1], alignItems: 'flex-start' }}>
                <CustomiseStatusTag status={r.status} side={side} />
                <Text variant="label" numberOfLines={2}>
                  {title}
                </Text>
                <Text variant="caption" color="inkMuted" numberOfLines={2}>
                  {r.lines.map((l) => l.value).join(' · ') || r.note || ''}
                </Text>
                <Text variant="label">{price}</Text>
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}
