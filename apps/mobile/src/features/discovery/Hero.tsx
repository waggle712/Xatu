import type { HomePage, Image, NearbyMaker } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SwingTag } from '../../components/SwingTag';
import { Press } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { useSession } from '../../store/session';
import { distanceText } from './distance';
import { itemTitle } from './FeedParts';

interface Slide {
  key: string;
  photo: Image | null;
  /** What it is: "Just made", "Meet the maker". */
  kind: string;
  title: string;
  /** Who made it: every slide is signed. */
  by?: { name: string; verified: boolean };
  detail?: string;
  to: string;
}

const MAX_SLIDES = 5;

/** The slides, only from what is really there: a festival, new and popular products, makers. */
export function useSlides(
  home: HomePage | undefined,
  makers: NearbyMaker[],
  festival: { slug: string; name: string; makers: number } | null,
): Slide[] {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const slides: Slide[] = [];
  if (festival) {
    slides.push({
      key: `festival:${festival.slug}`,
      photo: null,
      kind: t('v.hero.festival'),
      title: t('festival.banner', { name: festival.name }),
      detail: t('festival.makers', { count: festival.makers }),
      to: `/festivals/${festival.slug}`,
    });
  }
  const used = new Set<string>();
  const product = (section: 'new' | 'popular' | 'personalised') => {
    const item = home?.sections
      .find((s) => s.key === section)
      ?.items.find((i) => i.photo && !used.has(i.id));
    if (!item) return;
    used.add(item.id);
    slides.push({
      key: `${section}:${item.id}`,
      photo: item.photo,
      kind: t(`v.home.section.${section}.title`),
      title: itemTitle(item, language),
      by: { name: item.maker.businessName, verified: item.maker.verified },
      to: `/p/${item.id}`,
    });
  };
  product('new');
  for (const m of makers.filter((x) => x.cover).slice(0, 2)) {
    slides.push({
      key: `maker:${m.handle}`,
      photo: m.cover,
      kind: t('v.hero.maker'),
      title: m.businessName,
      detail: [m.areaName, distanceText(m.distanceKm, t)].filter(Boolean).join(', '),
      to: `/s/${m.handle}`,
    });
  }
  product('popular');
  product('personalised');
  return slides.slice(0, MAX_SLIDES);
}

/**
 * One large photo at a time, moved only by the person's own finger; the edge of the next one shows
 * that there is more. The words sit on a paper swing tag, like the one tied to a handmade thing,
 * hanging over the photo's edge.
 */
export function Hero({ slides, width }: { slides: Slide[]; width: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const [index, setIndex] = useState(0);
  if (slides.length === 0) return null;
  const side = theme.space[4];
  const gap = theme.space[3];
  const card = width - side * 2 - (slides.length > 1 ? theme.space[5] : 0);
  // Low enough that the products around it stay in sight.
  const photoHeight = Math.min(Math.round(card * 0.42), 260);
  return (
    <View style={{ gap: theme.space[3] }}>
      <ScrollView
        horizontal
        snapToInterval={card + gap}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) =>
          setIndex(
            Math.min(slides.length - 1, Math.round(e.nativeEvent.contentOffset.x / (card + gap))),
          )
        }
        style={{ width }}
        // Room under the tags for their shadow.
        contentContainerStyle={{ gap, paddingHorizontal: side, paddingBottom: theme.space[3] }}
      >
        {slides.map((s, i) => (
          <Press
            key={s.key}
            accessibilityRole="link"
            accessibilityLabel={[
              s.kind,
              s.title,
              s.by?.name,
              s.detail,
              t('v.hero.position', { n: i + 1, count: slides.length }),
            ]
              .filter(Boolean)
              .join(', ')}
            onPress={() => router.push(s.to as never)}
            haptic={false}
            style={{ width: card, flexGrow: 1 }}
          >
            {s.photo ? (
              <XImage
                image={s.photo}
                aspectRatio={card / photoHeight}
                borderRadius={theme.radius.lg}
                accessibilityLabel=""
              />
            ) : (
              <View
                style={{
                  height: photoHeight,
                  borderRadius: theme.radius.lg,
                  backgroundColor: c.coral,
                }}
              />
            )}
            {/* Grows to the tallest tag, so no slide leaves a gap above the dots. */}
            <SwingTag
              style={{
                flexGrow: 1,
                marginTop: -46,
                marginHorizontal: theme.space[3],
                minHeight: 84,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text variant="caption" weight={600} color="inkMuted">
                  {s.kind}
                </Text>
                <Text variant="title" numberOfLines={2}>
                  {s.title}
                </Text>
                {s.by ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Text variant="label" weight={500} color="inkMuted" numberOfLines={1}>
                      {t('v.by', { name: s.by.name })}
                    </Text>
                    {s.by.verified ? <VerifiedIcon size={14} color={c.midnight} /> : null}
                  </View>
                ) : s.detail ? (
                  <Text variant="label" weight={500} color="inkMuted" numberOfLines={1}>
                    {s.detail}
                  </Text>
                ) : null}
              </View>
              <ArrowRight size={22} strokeWidth={2} color={c.ink} />
            </SwingTag>
          </Press>
        ))}
      </ScrollView>
      {slides.length > 1 ? (
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: 5 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {slides.map((s, i) => (
            <View
              key={s.key}
              style={{
                width: 18,
                height: 3,
                borderRadius: 2,
                backgroundColor: i === index ? c.ink : c.taupe,
                opacity: i === index ? 1 : 0.5,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
