import type { FreshBatch } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useFocusEffect } from 'expo-router';
import { Clock } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { Card, SectionTitle, Skeleton, Tag } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { track } from '../../lib/analytics';
import { useProductTitle } from '../catalog/useProductTitle';
import type { Point } from '../discovery/api';
import { useFreshRail } from './api';

const CARD_WIDTH = 176;

/** Home's top rail: today's batches within 5 km, by ready time, "12 of 20 left" kept fresh. */
export function FreshRail({ point }: { point: Point }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const rail = useFreshRail(point, true, focused);
  const batches = rail.data?.batches ?? [];

  // One view event per time the rail is shown with data.
  const tracked = useRef(false);
  useEffect(() => {
    if (!rail.data || tracked.current) return;
    tracked.current = true;
    track('fresh_rail_viewed', { batch_count: rail.data.batches.length });
  }, [rail.data]);

  if (!point) return null;
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle title={t('fresh.title')} />
      </View>
      {rail.isPending ? (
        <View
          style={{ flexDirection: 'row', gap: theme.space[3], paddingHorizontal: theme.space[4] }}
        >
          <Skeleton width={CARD_WIDTH} height={220} />
          <Skeleton width={CARD_WIDTH} height={220} />
        </View>
      ) : batches.length === 0 ? (
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <Card tone="warm" style={{ gap: theme.space[3] }}>
            <Text>{rail.data?.open === false ? t('fresh.notYet') : t('fresh.empty')}</Text>
            <Button
              label={t('fresh.findMakers')}
              variant="secondary"
              onPress={() => router.navigate('/makers' as never)}
            />
          </Card>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}
        >
          {batches.map((b) => (
            <BatchCard key={b.id} batch={b} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function BatchCard({ batch }: { batch: FreshBatch }) {
  const { t, i18n } = useTranslation();
  const nameOf = useProductTitle();
  const theme = useTheme();
  const soldOut = batch.status === 'sold_out' || batch.left === 0;
  const ready = new Date(batch.readyAt);
  const readyLabel =
    batch.status === 'announced'
      ? t('fresh.readyAt', {
          time: ready.toLocaleTimeString(i18n.language === 'ta' ? 'ta-IN' : 'en-IN', {
            hour: 'numeric',
            minute: '2-digit',
            timeZone: 'Asia/Kolkata',
          }),
        })
      : t('fresh.readyNow');
  const name = nameOf(batch);
  const label = `${name}, ${batch.shop.businessName}. ${readyLabel}. ${
    soldOut ? t('fresh.soldOut') : t('fresh.left', { left: batch.left, total: batch.quantity })
  }`;
  return (
    <Card
      style={{ width: CARD_WIDTH, padding: 0, overflow: 'hidden' }}
      accessibilityLabel={label}
      onPress={() => router.push(`/p/${batch.productId}` as never)}
    >
      <View style={{ opacity: soldOut ? 0.55 : 1 }}>
        <XImage
          image={batch.photo}
          aspectRatio={4 / 3}
          borderRadius={0}
          accessibilityLabel={name}
        />
      </View>
      <View style={{ padding: theme.space[3], gap: 4 }}>
        <Text variant="label" numberOfLines={2}>
          {name}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {`${batch.shop.businessName}, ${t('fresh.km', { km: batch.distanceKm })}`}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Clock size={14} color={theme.colors.inkMuted} />
          <Text variant="caption" color="inkMuted">
            {readyLabel}
          </Text>
        </View>
        {soldOut ? (
          <Tag label={t('fresh.soldOut')} tone="warm" />
        ) : (
          <Tag label={t('fresh.left', { left: batch.left, total: batch.quantity })} tone="coral" />
        )}
      </View>
    </Card>
  );
}
