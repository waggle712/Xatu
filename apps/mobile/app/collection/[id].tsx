import type { CollectionView } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { BrandHeader, Skeleton } from '../../src/components/varor';
import { priceText } from '../../src/features/catalog/priceText';
import { ProductQuickView } from '../../src/features/catalog/QuickView';
import { useCollection } from '../../src/features/collections/api';
import { CollectionPhoto, collectionTitle } from '../../src/features/collections/CollectionPhoto';
import { ApiRequestError } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';

/** One photo and everything in it: tap a dot, or a line of the list below. */
export default function CollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const pageWidth = Math.min(width, 720);
  const language = useSession((s) => s.language);
  const query = useCollection(id);
  const pull = useRefreshByUser(query.refetch);
  const [viewing, setViewing] = useState<CollectionView['products'][number] | null>(null);
  const collection = query.data;
  const body = collection ? (language === 'ta' && collection.bodyTa) || collection.bodyEn : '';
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={collection ? collectionTitle(collection, language) : ''} />
        <OfflineBanner />
      </View>
      <ScrollView
        refreshControl={<RefreshControl {...pull} />}
        contentContainerStyle={{ paddingBottom: theme.space[8] }}
      >
        <View style={{ width: pageWidth, alignSelf: 'center', gap: theme.space[4] }}>
          {collection ? (
            <>
              <CollectionPhoto collection={collection} width={pageWidth} onProduct={setViewing} />
              <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
                {collection.shop ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push(`/s/${collection.shop!.handle}`)}
                    style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 4 }}
                  >
                    <Text weight={600} color="brand" style={{ flexShrink: 1 }}>
                      {t('v.by', { name: collection.shop.businessName })}
                    </Text>
                    {collection.shop.verified ? (
                      <VerifiedIcon size={16} color={theme.colors.midnight} />
                    ) : null}
                    <ChevronRight size={18} color={theme.colors.brand} />
                  </Pressable>
                ) : null}
                {body ? <Text>{body}</Text> : null}
                <View>
                  <Text variant="title" accessibilityRole="header">
                    {t('collections.inPhoto')}
                  </Text>
                  {collection.products.map((p) => (
                    <ProductLine key={p.id} product={p} onPress={() => setViewing(p)} />
                  ))}
                </View>
              </View>
            </>
          ) : query.isPending ? (
            <>
              <Skeleton height={pageWidth} radius={0} />
              <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
                <Skeleton height={22} width="50%" />
                <Skeleton height={72} />
                <Skeleton height={72} />
              </View>
            </>
          ) : gone ? (
            <EmptyState
              art="search"
              title={t('collections.gone')}
              body={t('collections.goneBody')}
            />
          ) : (
            <ErrorState
              message={errorMessage(query.error, t)}
              onRetry={() => void query.refetch()}
            />
          )}
        </View>
      </ScrollView>
      {viewing ? (
        <ProductQuickView subject={viewing} source="collection" onClose={() => setViewing(null)} />
      ) : null}
    </SafeAreaView>
  );
}

function ProductLine({
  product,
  onPress,
}: {
  product: CollectionView['products'][number];
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const name = (language === 'ta' && product.titleTa) || product.title;
  const price = priceText(product, t);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('collections.see', { name, price })}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingVertical: theme.space[3],
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {product.imageUrl ? (
        <Image
          source={{ uri: product.imageUrl }}
          style={{ width: 64, height: 64, borderRadius: theme.radius.sm }}
          contentFit="cover"
          accessible={false}
        />
      ) : (
        <View
          style={{
            width: 64,
            height: 64,
            borderRadius: theme.radius.sm,
            backgroundColor: theme.colors.surfaceWarm,
          }}
        />
      )}
      <View style={{ flex: 1 }}>
        <Text weight={600} numberOfLines={2}>
          {name}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {product.shopName}
        </Text>
        <Text weight={700}>{price}</Text>
      </View>
      <ChevronRight size={20} color={theme.colors.inkMuted} />
    </Pressable>
  );
}
