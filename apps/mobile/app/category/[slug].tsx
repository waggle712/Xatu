import { Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OfflineBanner } from '../../src/components/States';
import { BrandHeader, IconButton } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { useCollections } from '../../src/features/collections/api';
import { CollectionShelf } from '../../src/features/collections/CollectionShelf';
import { useHome, useMakers } from '../../src/features/discovery/api';
import { ProductBrowser } from '../../src/features/discovery/ProductBrowser';
import { useBuyerLocation } from '../../src/features/discovery/useBuyerLocation';
import { categoryLook, MakerCard, Rail } from '../../src/features/discovery/visuals';
import { useCategories } from '../../src/features/shop/api';
import { useSession } from '../../src/store/session';

/** One category: how much is on sale and what it is, the products, its makers and collections. */
export default function CategoryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const language = useSession((s) => s.language);
  const location = useBuyerLocation();
  const categories = useCategories();
  const home = useHome(location.point);
  const category = categories.data?.find((c) => c.slug === slug);
  const name = category ? (language === 'ta' ? category.nameTa : category.nameEn) : '';
  const here = home.data?.categories.find((c) => c.slug === slug);
  const about = category ? (language === 'ta' && category.aboutTa) || category.aboutEn : null;
  const makers = useMakers(location.point, { category: slug, sort: 'featured' }).data ?? [];
  const collections = useCollections({ category: slug });
  const [Icon, bg, fg] = categoryLook(slug);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ProductBrowser
        category={slug}
        top={(filterButton) => (
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <BrandHeader
              title={name}
              right={
                <View style={{ flexDirection: 'row' }}>
                  <IconButton
                    label={t('v.search.placeholder')}
                    icon={<Search size={24} strokeWidth={2} color={theme.colors.ink} />}
                    onPress={() => router.push('/search' as never)}
                  />
                  {filterButton}
                </View>
              }
            />
            <OfflineBanner />
          </View>
        )}
        header={
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: theme.space[3],
              paddingHorizontal: theme.space[4],
            }}
          >
            <View style={{ width: 72 }}>
              {here?.photo ? (
                <XImage
                  image={here.photo}
                  aspectRatio={1}
                  borderRadius={theme.radius.md}
                  accessibilityLabel=""
                />
              ) : (
                <View
                  style={{
                    height: 72,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.radius.md,
                    backgroundColor: theme.colors[bg],
                  }}
                >
                  <Icon size={32} strokeWidth={1.5} color={theme.colors[fg]} />
                </View>
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              {here ? (
                <Text variant="heading">
                  {t('v.home.makerProducts', { count: here.liveProducts })}
                </Text>
              ) : null}
              {about ? (
                <Text variant="label" weight={400} color="inkMuted">
                  {about}
                </Text>
              ) : null}
            </View>
          </View>
        }
        after={
          makers.length > 1 || collections.data?.length ? (
            <View style={{ gap: theme.space[5], paddingTop: theme.space[3] }}>
              {makers.length > 1 ? (
                <View style={{ gap: theme.space[3] }}>
                  <Text
                    variant="title"
                    accessibilityRole="header"
                    style={{ paddingHorizontal: theme.space[4] }}
                  >
                    {t('v.explore.makersOf', { name })}
                  </Text>
                  <Rail>
                    {makers.slice(0, 10).map((m) => (
                      <MakerCard key={m.handle} maker={m} width={200} />
                    ))}
                  </Rail>
                </View>
              ) : null}
              <CollectionShelf
                title={t('collections.category', { name })}
                collections={collections.data}
                width={Math.min(width, 720)}
              />
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}
