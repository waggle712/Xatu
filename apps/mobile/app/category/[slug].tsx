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

/** One category: a photo from it, what it is, its makers, photos to shop from, everything in it. */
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
  const heroHeight = Math.round(Math.min(width, 720) * 0.52);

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
          <View style={{ gap: theme.space[5] }}>
            {here?.photo ? (
              <XImage
                image={here.photo}
                aspectRatio={Math.min(width, 720) / heroHeight}
                borderRadius={0}
                accessibilityLabel=""
              />
            ) : (
              <View
                style={{
                  height: heroHeight * 0.6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.colors[bg],
                }}
              >
                <Icon size={72} strokeWidth={1.3} color={theme.colors[fg]} />
              </View>
            )}
            {about ? <Text style={{ paddingHorizontal: theme.space[4] }}>{about}</Text> : null}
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
        }
        title={(narrowed) =>
          here ? (
            <Text
              variant="title"
              accessibilityRole="header"
              style={{ paddingHorizontal: theme.space[4] }}
            >
              {narrowed
                ? t('v.search.products')
                : t('v.home.makerProducts', { count: here.liveProducts })}
            </Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
}
