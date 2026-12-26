import type { ReelsConfig } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { TextField } from '../../components/TextField';
import { useMyProducts } from '../catalog/api';
import { ProductTiles, type TileProduct } from '../catalog/ProductTiles';
import { useProductTitle } from '../catalog/useProductTitle';

/** The caption box with its counter. The limit comes from the reels config, never a constant. */
export function CaptionField({
  value,
  onChange,
  config,
}: {
  value: string;
  onChange: (v: string) => void;
  config: ReelsConfig;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <TextField
        label={t('reels.post.caption')}
        value={value}
        onChangeText={onChange}
        maxLength={config.captionMax}
        multiline
        placeholder={t('reels.post.captionHint')}
        style={{ minHeight: 96, textAlignVertical: 'top', paddingVertical: theme.space[3] }}
      />
      <Text
        variant="caption"
        color="inkMuted"
        style={{ alignSelf: 'flex-end' }}
        accessibilityLiveRegion="polite"
      >
        {t('reels.post.captionCount', { count: value.length, max: config.captionMax })}
      </Text>
    </View>
  );
}

/**
 * The seller's live products as small photos, up to config.maxProducts chosen. `keep` lists products
 * already tagged that may no longer be live, so they still show and can be untagged.
 */
export function ProductPicker({
  chosen,
  onChange,
  config,
  keep = [],
}: {
  chosen: string[];
  onChange: (ids: string[]) => void;
  config: ReelsConfig;
  keep?: TileProduct[];
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const products = useMyProducts();
  const nameOf = useProductTitle();
  const options = useMemo(() => {
    const live = (products.data ?? [])
      .filter((p) => p.status === 'active' && p.moderationStatus === 'live')
      .map((p) => ({
        id: p.id,
        title: nameOf(p) || t('reels.post.untitled'),
        imageUrl: p.photo?.urls.thumb ?? null,
      }));
    const known = new Set(live.map((p) => p.id));
    return [...keep.filter((k) => !known.has(k.id)), ...live];
  }, [products.data, keep, t, nameOf]);

  const full = chosen.length >= config.maxProducts;
  const toggle = (id: string) =>
    onChange(
      chosen.includes(id)
        ? chosen.filter((x) => x !== id)
        : chosen.length >= config.maxProducts
          ? chosen
          : [...chosen, id],
    );

  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="label">{t('reels.post.products', { max: config.maxProducts })}</Text>
      {products.isPending && keep.length === 0 ? (
        <ActivityIndicator color={theme.colors.brand} accessibilityLabel={t('states.loading')} />
      ) : products.isError && keep.length === 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text color="inkMuted">{t('reels.post.productsFailed')}</Text>
          <Button
            size="small"
            variant="secondary"
            label={t('states.retry')}
            accessibilityLabel={t('reels.post.productsRetry')}
            onPress={() => void products.refetch()}
          />
        </View>
      ) : options.length === 0 ? (
        <Text color="inkMuted">{t('reels.post.noProducts')}</Text>
      ) : (
        <>
          <Text variant="caption" color="inkMuted" accessibilityLiveRegion="polite">
            {t('reels.post.productsCount', { count: chosen.length, max: config.maxProducts })}
          </Text>
          <ProductTiles products={options} chosen={chosen} full={full} onPress={toggle} />
        </>
      )}
    </View>
  );
}
