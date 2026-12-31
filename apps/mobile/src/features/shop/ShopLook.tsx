import type { PublicShop } from '@xatu/shared';
import { WEEKDAYS } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { initials, makerColours } from '../../components/MakerAvatar';
import { SwingTag } from '../../components/SwingTag';
import { XImage } from '../../components/XImage';
import { useSession } from '../../store/session';
import { clockLabel, istNow } from './openNow';

/**
 * How a shop looks: the same pieces for buyers (app/s) and for the maker's preview before the shop
 * is sent (app/shop/preview), so a preview is never a promise the real page doesn't keep.
 */

/** Low enough that the first products stand on the same screen. */
export const coverHeightFor = (width: number) => Math.min(Math.round(width * 0.4), 260);

export const storyOf = (shop: Pick<PublicShop, 'storyEn' | 'storyTa'>, language: string) =>
  (language === 'ta' ? (shop.storyTa ?? shop.storyEn) : (shop.storyEn ?? shop.storyTa)) ?? '';

/** The maker's cover photo, or their initials on their own colour. */
export function ShopCover({
  name,
  cover,
  width,
  height,
}: {
  name: string;
  cover: PublicShop['cover'];
  width: number;
  height: number;
}) {
  const theme = useTheme();
  const [bg, fg] = makerColours(name);
  return cover ? (
    <XImage image={cover} aspectRatio={width / height} borderRadius={0} accessibilityLabel={name} />
  ) : (
    <View
      style={{
        height,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors[bg],
      }}
    >
      <Text
        color={fg}
        weight={700}
        maxFontSizeMultiplier={1}
        style={{ fontSize: 76, lineHeight: 90 }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {initials(name)}
      </Text>
    </View>
  );
}

/** Their name on the tag, with what they make and where. */
export function ShopNameTag({
  shop,
}: {
  shop: Pick<PublicShop, 'businessName' | 'verified' | 'category' | 'areaName' | 'city'>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  return (
    <SwingTag style={{ marginTop: -44, minHeight: 88 }}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text
            variant="title"
            accessibilityRole="header"
            numberOfLines={2}
            style={{ flexShrink: 1 }}
          >
            {shop.businessName}
          </Text>
          {shop.verified ? <VerifiedIcon size={20} color={theme.colors.midnight} /> : null}
        </View>
        <Text variant="label" weight={500} color="inkMuted">
          {[
            shop.category
              ? language === 'ta'
                ? shop.category.nameTa
                : shop.category.nameEn
              : null,
            shop.areaName ?? shop.city,
          ]
            .filter(Boolean)
            .join(', ')}
        </Text>
        {shop.verified ? (
          <Text variant="caption" weight={600} color="midnight">
            {t('shop.public.verified')}
          </Text>
        ) : null}
      </View>
    </SwingTag>
  );
}

type AboutShop = Pick<
  PublicShop,
  'areaName' | 'city' | 'openingHours' | 'pickupAvailable' | 'localDelivery'
>;

/** Where, when and how: the facts a buyer needs before ordering or going there. */
export function ShopAbout({ shop, story }: { shop: AboutShop; story: string }) {
  const { t } = useTranslation();
  const language = useSession((x) => x.language);
  const theme = useTheme();
  const today = istNow().day;
  const ways = [
    shop.pickupAvailable ? t('v.product.mode.pickup') : null,
    shop.localDelivery ? t('v.product.mode.local_delivery') : null,
  ].filter((x) => x !== null);
  return (
    <View style={{ gap: theme.space[5] }}>
      {story ? (
        <View style={{ gap: theme.space[1] }}>
          <Text variant="heading">{t('shop.public.story')}</Text>
          <Text>{story}</Text>
        </View>
      ) : null}
      <View style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.store.where')}</Text>
        <Text>
          {[shop.areaName, shop.city].filter(Boolean).join(', ')} ({t('shop.public.approx')})
        </Text>
      </View>
      {ways.length > 0 ? (
        <View style={{ gap: theme.space[1] }}>
          <Text variant="heading">{t('catalog.page.howToGet')}</Text>
          {ways.map((w) => (
            <Text key={w}>{w}</Text>
          ))}
        </View>
      ) : null}
      <View>
        <Text variant="heading">{t('shop.public.hours')}</Text>
        {WEEKDAYS.map((d) => (
          <View
            key={d}
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              columnGap: theme.space[3],
              minHeight: 40,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line,
            }}
          >
            <Text weight={d === today ? 700 : 400}>{t(`shop.hours.days.${d}`)}</Text>
            <Text
              weight={d === today ? 700 : 400}
              color={d === today ? 'ink' : 'inkMuted'}
              style={{ flexShrink: 1 }}
            >
              {(shop.openingHours[d] ?? [])
                .map((r) => `${clockLabel(r.open, language)} – ${clockLabel(r.close, language)}`)
                .join(', ') || t('shop.hours.closed')}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.store.policies')}</Text>
        <Text color="inkMuted">{t('v.store.policiesBody')}</Text>
      </View>
    </View>
  );
}
