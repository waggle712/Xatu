import type { CollectionView } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Band, SectionTitle } from '../../components/varor';
import { useSession } from '../../store/session';
import { ProductQuickView } from '../catalog/QuickView';
import { CollectionPhoto, collectionTitle } from './CollectionPhoto';

/** Collections one under the other, each photo as wide as the page. Nothing while there are none. */
export function CollectionShelf({
  title,
  collections,
  width,
}: {
  title: string;
  collections: readonly CollectionView[] | undefined;
  width: number;
}) {
  const theme = useTheme();
  if (!collections?.length) return null;
  return (
    <Band tone="plain">
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle title={title} />
      </View>
      <View style={{ gap: theme.space[6] }}>
        {collections.map((c) => (
          <CollectionBlock key={c.id} collection={c} width={width} />
        ))}
      </View>
    </Band>
  );
}

function CollectionBlock({ collection, width }: { collection: CollectionView; width: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const [viewing, setViewing] = useState<CollectionView['products'][number] | null>(null);
  return (
    <View style={{ gap: theme.space[2] }}>
      <CollectionPhoto
        collection={collection}
        width={width}
        onProduct={setViewing}
        onPhoto={() => router.push(`/collection/${collection.id}` as never)}
      />
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <Text variant="heading">{collectionTitle(collection, language)}</Text>
        {collection.shop ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text variant="label" weight={500} color="inkMuted" numberOfLines={1}>
              {t('v.by', { name: collection.shop.businessName })}
            </Text>
            {collection.shop.verified ? (
              <VerifiedIcon size={14} color={theme.colors.midnight} />
            ) : null}
          </View>
        ) : null}
      </View>
      {viewing ? (
        <ProductQuickView subject={viewing} source="collection" onClose={() => setViewing(null)} />
      ) : null}
    </View>
  );
}
