import { useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorState, OfflineBanner } from '../src/components/States';
import { BrandHeader, Skeleton } from '../src/components/varor';
import { useCategoriesNearby } from '../src/features/discovery/categories';
import { CategoryTile } from '../src/features/discovery/visuals';
import { errorMessage } from '../src/lib/errors';

/** Every category, with how much of it is on sale nearby. */
export default function CategoriesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const { list, categories } = useCategoriesNearby();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const columns = width >= 560 ? 5 : 3;
  const tile = Math.floor((contentWidth - 12 * (columns - 1)) / columns);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={t('v.home.categories')} />
        <OfflineBanner />
      </View>
      <ScrollView
        contentContainerStyle={{
          alignSelf: 'center',
          width: contentWidth,
          paddingTop: theme.space[2],
          paddingBottom: theme.space[8],
        }}
      >
        {categories.isError && list.length === 0 ? (
          <ErrorState
            message={errorMessage(categories.error, t)}
            onRetry={() => void categories.refetch()}
          />
        ) : (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              columnGap: 12,
              rowGap: theme.space[5],
            }}
          >
            {categories.isPending
              ? Array.from({ length: 6 }, (_, i) => (
                  <Skeleton key={i} width={tile} height={tile} radius={theme.radius.md} />
                ))
              : list.map((c) => (
                  <CategoryTile
                    key={c.slug}
                    slug={c.slug}
                    label={c.label}
                    photo={c.photo}
                    detail={
                      c.products
                        ? t('v.home.makerProducts', { count: c.products })
                        : c.products === 0
                          ? t('v.explore.noneYet')
                          : ' '
                    }
                    quiet={c.products === 0}
                    width={tile}
                  />
                ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
