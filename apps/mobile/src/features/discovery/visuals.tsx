import type { NearbyMaker } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import {
  Amphora,
  Cake,
  Flower2,
  Gem,
  LayoutGrid,
  type LucideIcon,
  Palette,
  Shirt,
  Soup,
  Sprout,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { HexAvatar } from '../../components/HexAvatar';
import { Press, RatingPill } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { makerExtras } from '../../demo/extras';
import { demoImage } from '../../demo/fixtures';
import { distanceText } from './FeedParts';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  cakes: Cake,
  crafts: Palette,
  clothing: Shirt,
  beauty: Flower2,
  plants: Sprout,
  jewellery: Gem,
  terracotta: Amphora,
  food: Soup,
};

export const categoryIcon = (slug: string | null): LucideIcon =>
  (slug && CATEGORY_ICONS[slug]) || LayoutGrid;

/** Square category tile with an icon over a sage wash; selected = forest green. */
export function CategoryTile({
  slug,
  label,
  selected,
  onPress,
  size = 76,
}: {
  slug: string | null;
  label: string;
  selected: boolean;
  onPress: () => void;
  size?: number;
}) {
  const theme = useTheme();
  const Icon = categoryIcon(slug);
  const fg = selected ? theme.colors.onMarigold : theme.colors.brand;
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: size,
        minHeight: size + 10,
        paddingVertical: 10,
        paddingHorizontal: 4,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        gap: 6,
        backgroundColor: selected ? theme.colors.marigold : theme.colors.sageSoft,
        borderWidth: 1,
        borderColor: selected ? theme.colors.marigold : 'transparent',
      }}
    >
      <Icon
        size={26}
        strokeWidth={1.7}
        color={selected ? theme.colors.onMarigold : theme.colors.coral}
      />
      <Text
        variant="caption"
        numberOfLines={2}
        maxFontSizeMultiplier={1.3}
        style={{
          textAlign: 'center',
          color: fg,
          fontFamily: 'HindMadurai_600SemiBold',
          lineHeight: 15,
        }}
      >
        {label}
      </Text>
    </Press>
  );
}

/** Maker card for horizontal rails: cover, round logo, name ✓, rating and distance. */
export function MakerCard({ maker, width = 220 }: { maker: NearbyMaker; width?: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const x = makerExtras(maker.handle);
  const demoCover = x?.cover ?? x?.portrait;
  const cover = maker.cover ?? (demoCover ? demoImage(demoCover) : null);
  const logo = x?.logo ? demoImage(x.logo) : x?.portrait ? demoImage(x.portrait) : null;
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={`${maker.businessName}, ${distanceText(maker.distanceKm, t)}`}
      onPress={() => router.push(`/s/${maker.handle}`)}
      style={{
        width,
        borderRadius: theme.radius.lg,
        overflow: 'hidden',
        backgroundColor: theme.colors.surfaceRaised,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      {cover ? (
        <XImage image={cover} aspectRatio={2.3} accessibilityLabel="" />
      ) : (
        <View style={{ aspectRatio: 2.3, backgroundColor: theme.colors.sageSoft }} />
      )}
      <View
        style={{
          flexDirection: 'row',
          gap: theme.space[2],
          padding: theme.space[3],
          paddingTop: 0,
        }}
      >
        <View
          style={{
            marginTop: -22,
            width: 48,
            height: 48,
            borderRadius: 24,
            overflow: 'hidden',
            borderWidth: 3,
            borderColor: theme.colors.surfaceRaised,
            backgroundColor: theme.colors.surfaceWarm,
          }}
        >
          {logo ? (
            <XImage image={logo} aspectRatio={1} accessibilityLabel="" />
          ) : (
            <HexAvatar name={maker.businessName} size={42} />
          )}
        </View>
        <View style={{ flex: 1, paddingTop: theme.space[2], gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
              {maker.businessName}
            </Text>
            {maker.verified ? <VerifiedIcon size={15} color={theme.colors.sage} /> : null}
          </View>
          <Text variant="caption" color="inkMuted" numberOfLines={1}>
            {[maker.areaName, distanceText(maker.distanceKm, t)].filter(Boolean).join(' · ')}
          </Text>
          {x ? (
            <View style={{ marginTop: 4, alignSelf: 'flex-start' }}>
              <RatingPill rating={x.rating} count={x.reviews} overlay={false} />
            </View>
          ) : null}
        </View>
      </View>
    </Press>
  );
}
