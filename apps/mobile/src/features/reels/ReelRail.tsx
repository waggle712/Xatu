import type { ReelView } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Play } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Band, Press, SectionTitle } from '../../components/varor';
import { useSession } from '../../store/session';
import { priceText } from '../catalog/priceText';
import { Rail } from '../discovery/visuals';

/**
 * One reel as a still: its cover, a play sign, and the first thing tagged in it. On a product's
 * own page (`about`) it names that product, not whichever was tagged first.
 */
export function ReelTile({
  reel,
  width,
  about,
}: {
  reel: ReelView;
  width: number;
  about?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const product = reel.products.find((p) => p.id === about) ?? reel.products[0];
  const name = product
    ? (language === 'ta' && product.titleTa) || product.title
    : reel.caption || reel.shop.businessName;
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={t('reels.openReel', { name, shop: reel.shop.businessName })}
      onPress={() => router.push(`/reel/${reel.id}` as never)}
      haptic={false}
      style={{ width, gap: 6 }}
    >
      <View
        style={{
          aspectRatio: 3 / 4,
          borderRadius: theme.radius.sm,
          overflow: 'hidden',
          backgroundColor: theme.colors.photoBlack,
        }}
      >
        <Image
          source={{ uri: reel.coverUrl }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={200}
          recyclingKey={reel.id}
          accessible={false}
        />
        <View
          style={{
            position: 'absolute',
            left: 8,
            bottom: 8,
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.scrim,
          }}
        >
          <Play size={16} color={theme.colors.onPhoto} fill={theme.colors.onPhoto} />
        </View>
      </View>
      <View>
        {product ? (
          <Text variant="label" weight={700}>
            {priceText(product, t)}
          </Text>
        ) : null}
        <Text variant="caption" numberOfLines={2}>
          {name}
        </Text>
      </View>
    </Press>
  );
}

/** A row of reels under a heading. Nothing at all while there are none. */
export function ReelRail({
  title,
  reels,
  about,
  onAll,
}: {
  title: string;
  reels: readonly ReelView[];
  /** The product whose page this is on. */
  about?: string;
  onAll?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (reels.length === 0) return null;
  return (
    <Band>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle
          title={title}
          {...(onAll ? { action: t('v.seeAll'), onAction: onAll } : {})}
        />
      </View>
      <Rail>
        {reels.map((r) => (
          <ReelTile key={r.id} reel={r} width={150} about={about} />
        ))}
      </Rail>
    </Band>
  );
}
