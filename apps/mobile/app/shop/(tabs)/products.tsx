import type { SellerProductCard } from '@xatu/shared';
import { Button, Chip, fontFor, useTheme } from '@xatu/ui';
import { Plus, Search } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, TextInput, View } from 'react-native';
import { EmptyState, ErrorState } from '../../../src/components/States';
import { Band, Block, PageTitle, Skeleton } from '../../../src/components/varor';
import { useMyProducts } from '../../../src/features/catalog/api';
import { SellerProductList, startNewProduct } from '../../../src/features/catalog/ProductLists';
import { MakerPage } from '../../../src/features/shop/MakerPage';
import { useFeatureFlag } from '../../../src/lib/analytics';
import { errorMessage } from '../../../src/lib/errors';

type Filter = 'all' | 'active' | 'draft' | 'paused' | 'archived' | 'soldOut';

/** With fewer products than this the list is quicker to read than to search. */
const SEARCH_FROM = 9;

const matches = (p: SellerProductCard, words: string) =>
  [p.title, p.titleTa].some((s) => s?.toLocaleLowerCase().includes(words));

const soldOut = (p: SellerProductCard) =>
  p.status === 'active' && !p.madeToOrder && p.totalStock === 0;

/** Everything the maker sells, with its price, stock and whether buyers can see it. */
export default function MakerProducts() {
  const { t } = useTranslation();
  const theme = useTheme();
  const catalog = useFeatureFlag('catalog');
  const [filter, setFilter] = useState<Filter>('all');
  const [text, setText] = useState('');
  const mine = useMyProducts();
  const archived = useMyProducts(true, filter === 'archived');
  const query = filter === 'archived' ? archived : mine;
  const all = mine.data ?? [];
  const searchable = (query.data ?? []).length >= SEARCH_FROM;
  const words = searchable ? text.trim().toLocaleLowerCase() : '';
  const list = (query.data ?? [])
    .filter((p) =>
      filter === 'all' || filter === 'archived'
        ? true
        : filter === 'soldOut'
          ? soldOut(p)
          : p.status === filter,
    )
    .filter((p) => !words || matches(p, words));
  // Only filters that would find something, and the archive, which is loaded when asked for.
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('v.maker.products.all') },
    ...(['active', 'draft', 'paused'] as const)
      .filter((s) => all.some((p) => p.status === s))
      .map((s) => ({ key: s, label: t(`catalog.status.${s}`) })),
    ...(all.some(soldOut) ? [{ key: 'soldOut' as const, label: t('catalog.soldOut') }] : []),
    { key: 'archived', label: t('catalog.status.archived') },
  ];

  return (
    <MakerPage
      onRefresh={() => query.refetch()}
      header={(shop) => (
        <View style={{ paddingVertical: theme.space[3] }}>
          <PageTitle
            title={t('catalog.products')}
            trailing={
              catalog && shop.status !== 'suspended' ? (
                <Button
                  size="small"
                  label={t('v.maker.products.add')}
                  accessibilityLabel={t('catalog.addProduct')}
                  icon={<Plus size={18} strokeWidth={2.4} color={theme.colors.onMarigold} />}
                  onPress={startNewProduct}
                />
              ) : undefined
            }
          />
        </View>
      )}
    >
      {() => (
        <>
          {searchable ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[2],
                minHeight: 48,
                marginHorizontal: theme.space[4],
                paddingHorizontal: theme.space[3],
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: theme.colors.taupe,
                backgroundColor: theme.colors.surfaceRaised,
              }}
            >
              <Search size={20} strokeWidth={2} color={theme.colors.inkMuted} />
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={t('v.maker.products.search')}
                placeholderTextColor={theme.colors.inkMuted}
                accessibilityLabel={t('v.maker.products.search')}
                returnKeyType="search"
                clearButtonMode="while-editing"
                autoCorrect={false}
                maxLength={60}
                style={{
                  flex: 1,
                  minHeight: 46,
                  fontSize: 16,
                  color: theme.colors.ink,
                  fontFamily: fontFor(500, text || t('v.maker.products.search')),
                }}
              />
            </View>
          ) : null}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="radiogroup"
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
          >
            {filters.map((f) => (
              <Chip
                key={f.key}
                accessibilityRole="radio"
                label={f.label}
                selected={filter === f.key}
                onPress={() => setFilter(f.key)}
              />
            ))}
          </ScrollView>
          {query.isPending ? (
            <Block>
              <Skeleton height={72} />
              <Skeleton height={72} />
              <Skeleton height={72} />
            </Block>
          ) : query.isError ? (
            <ErrorState
              message={errorMessage(query.error, t)}
              onRetry={() => void query.refetch()}
            />
          ) : list.length === 0 ? (
            <EmptyState
              art="photo"
              title={t(all.length === 0 ? 'catalog.noProducts' : 'v.maker.products.none')}
              body={t(
                all.length === 0
                  ? 'catalog.noProductsBody'
                  : words
                    ? 'v.maker.products.noneFound'
                    : 'v.maker.products.noneBody',
              )}
              action={
                all.length === 0 && catalog ? (
                  <Button label={t('catalog.addProduct')} onPress={startNewProduct} />
                ) : undefined
              }
            />
          ) : (
            <Band
              style={{
                gap: 0,
                paddingVertical: 0,
                marginTop: theme.space[2],
                marginHorizontal: theme.space[4],
                borderRadius: theme.radius.md,
                borderWidth: 1,
                borderColor: theme.colors.line,
                overflow: 'hidden',
              }}
            >
              <SellerProductList products={list} />
            </Band>
          )}
        </>
      )}
    </MakerPage>
  );
}
