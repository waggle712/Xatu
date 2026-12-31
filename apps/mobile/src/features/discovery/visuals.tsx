import type { Image, NearbyMaker } from '@xatu/shared';
import { type ColorToken, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import {
  Amphora,
  CakeSlice,
  Flower2,
  Gem,
  LayoutGrid,
  type LucideIcon,
  Scissors,
  Shapes,
  Shirt,
  Soup,
  Sprout,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { initials, MakerAvatar, makerColours } from '../../components/MakerAvatar';
import { Press } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { distanceText } from './distance';

const CATEGORY_LOOK: Record<string, [LucideIcon, ColorToken, ColorToken]> = {
  cakes: [CakeSlice, 'coralSoft', 'ink'],
  crafts: [Scissors, 'midnightSoft', 'midnight'],
  clothing: [Shirt, 'blush', 'brand'],
  beauty: [Flower2, 'coralSoft', 'ink'],
  plants: [Sprout, 'blush', 'brand'],
  jewellery: [Gem, 'midnightSoft', 'midnight'],
  terracotta: [Amphora, 'coralSoft', 'ink'],
  food: [Soup, 'blush', 'brand'],
};

export const categoryLook = (slug: string): [LucideIcon, ColorToken, ColorToken] =>
  CATEGORY_LOOK[slug] ?? [Shapes, 'surfaceWarm', 'ink'];

/** A row that scrolls sideways, lined up with the page margin. */
export function Rail({ children, gap = 12 }: { children: ReactNode; gap?: number }) {
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap, paddingHorizontal: theme.space[4] }}
    >
      {children}
    </ScrollView>
  );
}

/**
 * A category: a photo of something really on sale in it, its name underneath. Without a photo
 * (nothing nearby yet) it shows the category's own symbol on a flat colour.
 */
export function CategoryTile({
  slug,
  label,
  photo,
  width,
  detail,
  round = false,
  quiet = false,
}: {
  slug: string;
  label: string;
  photo: Image | null;
  width: number;
  /** For example "12 products". */
  detail?: string;
  round?: boolean;
  /** Nothing in it nearby yet: its picture stands back behind the others. */
  quiet?: boolean;
}) {
  const theme = useTheme();
  const corner = round ? width / 2 : theme.radius.md;
  const [Icon, bg, fg] = categoryLook(slug);
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      onPress={() => router.push(`/category/${slug}` as never)}
      haptic={false}
      style={{ width, gap: 6 }}
    >
      {photo ? (
        <XImage image={photo} aspectRatio={1} borderRadius={corner} accessibilityLabel="" />
      ) : (
        <View
          style={{
            aspectRatio: 1,
            borderRadius: corner,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors[bg],
            opacity: quiet ? 0.45 : 1,
          }}
        >
          <Icon size={width * 0.38} strokeWidth={1.5} color={theme.colors[fg]} />
        </View>
      )}
      {/* A circle leaves room beside it: a long Tamil name may use it. */}
      <View style={round && { marginHorizontal: -5 }}>
        <Text
          variant="caption"
          weight={quiet ? 500 : 600}
          color={quiet ? 'inkMuted' : undefined}
          numberOfLines={round ? 3 : 2}
          maxFontSizeMultiplier={1.4}
          style={{ textAlign: detail ? 'left' : 'center' }}
        >
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" color="inkMuted" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}

/** The last one in a row of categories: opens the page with all of them. */
export function AllCategoriesTile({ width, round = false }: { width: number; round?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={`${t('v.seeAll')}, ${t('v.home.categories')}`}
      onPress={() => router.push('/categories' as never)}
      haptic={false}
      style={{ width, gap: 6 }}
    >
      <View
        style={{
          aspectRatio: 1,
          borderRadius: round ? width / 2 : theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.blush,
        }}
      >
        <LayoutGrid size={width * 0.34} strokeWidth={1.7} color={theme.colors.brand} />
      </View>
      <Text
        variant="caption"
        weight={600}
        color="brand"
        numberOfLines={2}
        maxFontSizeMultiplier={1.4}
        style={{ textAlign: 'center' }}
      >
        {t('v.seeAll')}
      </Text>
    </Press>
  );
}

/** A maker's shop: its own cover photo (or its initials on the shop's colour), name and place. */
export function MakerCard({ maker, width = 236 }: { maker: NearbyMaker; width?: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [bg, fg] = makerColours(maker.businessName);
  const place = [maker.areaName, distanceText(maker.distanceKm, t)].filter(Boolean).join(', ');
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={[
        maker.businessName,
        maker.verified ? t('a11y.verified') : null,
        place,
        t('v.home.makerProducts', { count: maker.liveProducts }),
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push(`/s/${maker.handle}`)}
      haptic={false}
      style={{ width, gap: theme.space[2] }}
    >
      {maker.cover ? (
        <XImage
          image={maker.cover}
          aspectRatio={16 / 9}
          borderRadius={theme.radius.sm}
          accessibilityLabel=""
        />
      ) : (
        <View
          style={{
            aspectRatio: 16 / 9,
            borderRadius: theme.radius.sm,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors[bg],
          }}
        >
          <Text variant="hero" color={fg} maxFontSizeMultiplier={1}>
            {initials(maker.businessName)}
          </Text>
        </View>
      )}
      <View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {maker.businessName}
          </Text>
          {maker.verified ? <VerifiedIcon size={16} color={theme.colors.midnight} /> : null}
        </View>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {place}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {t('v.home.makerProducts', { count: maker.liveProducts })}
        </Text>
      </View>
    </Press>
  );
}

/** A maker as a line, for lists and search suggestions. */
export function MakerRow({ maker }: { maker: NearbyMaker }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={`${maker.businessName}, ${distanceText(maker.distanceKm, t)}`}
      onPress={() => router.push(`/s/${maker.handle}`)}
      haptic={false}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: 72,
        paddingVertical: theme.space[2],
      }}
    >
      <MakerAvatar square name={maker.businessName} image={maker.cover} size={60} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {maker.businessName}
          </Text>
          {maker.verified ? <VerifiedIcon size={16} color={theme.colors.midnight} /> : null}
        </View>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {[maker.areaName, distanceText(maker.distanceKm, t)].filter(Boolean).join(', ')}
        </Text>
      </View>
      <Text variant="caption" color="inkMuted">
        {t('v.home.makerProducts', { count: maker.liveProducts })}
      </Text>
    </Press>
  );
}
