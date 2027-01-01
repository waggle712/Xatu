import { festive, Text, useTheme } from '@xatu/ui';
import { Redirect, router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { OfflineBanner } from '../../components/States';
import { SimplePage } from '../../components/SimplePage';
import { Block, Press, SectionTitle } from '../../components/varor';
import { useServerFlag } from '../flags/api';
import { useFeed } from '../discovery/api';
import { useCategoriesNearby } from '../discovery/categories';
import { ProductTile, TileGrid, TileSkeletons } from '../discovery/ProductTile';
import { useBuyerLocation } from '../discovery/useBuyerLocation';
import { Rail } from '../discovery/visuals';
import { KolamCard } from '../play/PlayBand';
import { FESTIVALS, festivalsFrom, todayInIndia } from './calendar';
import { GarlandStrip, openFestival, SceneArt, useFestivalTitle, useFestivalWhen } from './Festive';

const SHELVES = 2;
const COMING = 6;

/** One festival: its picture and day, what makers near you sell for it, and what comes next. */
export function CelebrationScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const pageWidth = Math.min(width, 720);
  const contentWidth = pageWidth - theme.space[4] * 2;
  const when = useFestivalWhen();
  const heading = useFestivalTitle();
  const play = useServerFlag('play');
  const location = useBuyerLocation();
  const { list } = useCategoriesNearby();
  const nearby = useFeed(location.point, null);
  const today = todayInIndia();
  // The same festival comes back every year: the one that is on, else the next one.
  const festival =
    festivalsFrom(today).find((f) => f.id === id) ?? FESTIVALS.find((f) => f.id === id);
  // An old link to a festival that is no longer in the list: the list itself.
  if (!festival) return <Redirect href="/" />;
  const shelves = festival.shop
    .flatMap((slug) => list.filter((c) => c.slug === slug && c.products))
    .slice(0, SHELVES);
  const items = nearby.data?.pages.flatMap((p) => p.items).slice(0, 6) ?? [];
  const coming = festivalsFrom(today)
    .filter((f) => f !== festival && f.day >= today)
    .slice(0, COMING);

  return (
    <SimplePage title={t(`season.${festival.id}.name`)} flush>
      <View style={{ backgroundColor: festive[festival.ground], alignItems: 'center' }}>
        <GarlandStrip kind={festival.garland} width={pageWidth} />
        <View style={{ paddingVertical: theme.space[2] }}>
          <SceneArt scene={festival.scene} height={188} />
        </View>
        <View
          style={{
            alignItems: 'center',
            gap: theme.space[1],
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[6],
          }}
        >
          <Text variant="display" style={{ color: festive.cream, textAlign: 'center' }}>
            {heading(festival)}
          </Text>
          <Text style={{ color: festive.cream, textAlign: 'center' }}>{when(festival)}</Text>
          {festival.moon ? (
            <Text
              variant="label"
              weight={400}
              style={{ color: festive.cream, textAlign: 'center' }}
            >
              {t('season.moon')}
            </Text>
          ) : null}
        </View>
      </View>
      <OfflineBanner />
      {shelves.map((c) => (
        <CategoryShelf key={c.slug} slug={c.slug} label={c.label} />
      ))}
      {shelves.length === 0 && (nearby.isPending || items.length > 0) ? (
        <Block>
          <SectionTitle title={t('v.home.nearby')} />
          {nearby.isPending ? (
            <TileSkeletons width={contentWidth} count={3} dense />
          ) : (
            <TileGrid items={items} width={contentWidth} source="feed" dense />
          )}
        </Block>
      ) : null}
      {play ? (
        <Block>
          <SectionTitle title={t('play.title')} />
          <KolamCard width={contentWidth} />
        </Block>
      ) : null}
      <Block>
        <SectionTitle title={t('season.next')} />
        <View>
          {coming.map((f) => (
            <Press
              key={`${f.id}${f.day}`}
              accessibilityRole="button"
              accessibilityLabel={`${t(`season.${f.id}.name`)}, ${when(f)}`}
              onPress={() => openFestival(f.id, 'list')}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[3],
                minHeight: 72,
              }}
            >
              <View
                style={{
                  width: 64,
                  height: 56,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: theme.radius.md,
                  backgroundColor: festive[f.ground],
                }}
              >
                <SceneArt scene={f.scene} height={46} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="heading">{t(`season.${f.id}.name`)}</Text>
                <Text variant="label" weight={400} color="inkMuted">
                  {when(f)}
                </Text>
              </View>
              <ChevronRight size={20} color={theme.colors.inkMuted} />
            </Press>
          ))}
        </View>
      </Block>
    </SimplePage>
  );
}

/** What is on sale nearby in one category that people look for on that day. */
function CategoryShelf({ slug, label }: { slug: string; label: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useBuyerLocation();
  const feed = useFeed(location.point, slug);
  const items = feed.data?.pages[0]?.items ?? [];
  if (!feed.isPending && items.length === 0) return null;
  return (
    <Block style={{ paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle
          title={label}
          action={t('v.seeAll')}
          onAction={() => router.push(`/category/${slug}` as never)}
        />
      </View>
      {feed.isPending ? (
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <TileSkeletons width={360} count={3} dense />
        </View>
      ) : (
        <Rail>
          {items.slice(0, 10).map((item, i) => (
            <ProductTile key={item.id} item={item} width={132} position={i} source="feed" />
          ))}
        </Rail>
      )}
    </Block>
  );
}
