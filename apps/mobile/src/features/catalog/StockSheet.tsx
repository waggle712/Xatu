import { MAX_STOCK, type ProductVariantView, type SellerProductCard } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Sheet } from '../../components/Sheet';
import { ErrorState } from '../../components/States';
import { Skeleton } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { useSellerProduct, useSetStock } from './api';
import { Stepper } from './parts';
import { useProductTitle } from './useProductTitle';

/** Quick taps are saved together after this pause (and at once when the sheet closes). */
const PAUSE_MS = 500;

/** How many are ready to sell, changed from the list without opening the product. */
export function StockSheet({
  product,
  onClose,
}: {
  product: SellerProductCard;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const title = useProductTitle();
  const query = useSellerProduct(product.id, false);
  // What was remembered may be older than the last sale, so ask again each time it opens.
  const { refetch } = query;
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    void refetch().finally(() => setFresh(true));
  }, [refetch]);
  const variants = query.data?.variants ?? [];

  return (
    <Sheet
      testID="stock-sheet"
      title={t('catalog.stock.title')}
      body={title(product)}
      onClose={onClose}
    >
      {!fresh ? (
        <Skeleton height={56} />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void refetch()} />
      ) : (
        <View style={{ gap: theme.space[5] }}>
          {variants.map((v) => (
            <StockRow
              key={v.id}
              productId={product.id}
              variant={v}
              only={variants.length === 1}
              reload={async () =>
                (await refetch()).data?.variants.find((x) => x.id === v.id)?.stock
              }
            />
          ))}
        </View>
      )}
    </Sheet>
  );
}

function StockRow({
  productId,
  variant,
  only,
  reload,
}: {
  productId: string;
  variant: ProductVariantView;
  only: boolean;
  reload: () => Promise<number | undefined>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const { mutateAsync } = useSetStock(productId);
  const [value, setValue] = useState(variant.stock);
  const [note, setNote] = useState<'saving' | 'saved' | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** What the maker wants, and what the server last said: saved one after the other, in order. */
  const wanted = useRef(variant.stock);
  const known = useRef(variant.stock);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const save = async () => {
    clearTimeout(timer.current);
    if (busy.current || wanted.current === known.current) return;
    busy.current = true;
    try {
      while (wanted.current !== known.current) {
        const stock = wanted.current;
        await mutateAsync({ variantId: variant.id, stock, stockBefore: known.current });
        known.current = stock;
      }
      setNote('saved');
    } catch (err) {
      // Someone bought one, or it is in a bag: show the real number, and why nothing was saved.
      setNote(null);
      setError(err);
      known.current = (await reload().catch(() => undefined)) ?? known.current;
      wanted.current = known.current;
      setValue(known.current);
    } finally {
      busy.current = false;
    }
  };
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => void latest.current(), []);

  const change = (stock: number) => {
    wanted.current = stock;
    setValue(stock);
    setError(null);
    setNote('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void latest.current(), PAUSE_MS);
  };

  const name = (lang === 'ta' && variant.labelTa) || variant.label;
  return (
    <View style={{ gap: theme.space[2] }}>
      <Stepper
        label={only || !name ? t('catalog.details.stock') : name}
        value={value}
        min={0}
        max={MAX_STOCK}
        onChange={change}
      />
      <View
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
      >
        <Text
          variant="caption"
          color={error ? 'critical' : 'inkMuted'}
          accessibilityLiveRegion="polite"
          style={{ flex: 1 }}
        >
          {error ? errorMessage(error, t) : note ? t(`catalog.save.${note}`) : ''}
        </Text>
        {value > 0 ? (
          <Button
            size="small"
            variant="secondary"
            label={t('catalog.stock.none')}
            onPress={() => change(0)}
          />
        ) : null}
      </View>
    </View>
  );
}
