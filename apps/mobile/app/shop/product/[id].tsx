import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SimplePage } from '../../../src/components/SimplePage';
import { ErrorState, OfflineBanner } from '../../../src/components/States';
import { Block, Skeleton } from '../../../src/components/varor';
import { useSellerProduct } from '../../../src/features/catalog/api';
import { ProductEditor } from '../../../src/features/catalog/ProductEditor';
import { useMyShop } from '../../../src/features/shop/api';
import { errorMessage } from '../../../src/lib/errors';

/** New listing (`?new=1`, id made on the phone) or editing an existing product. */
export default function ProductEditScreen() {
  const { id, new: isNewParam } = useLocalSearchParams<{ id: string; new?: string }>();
  const isNew = isNewParam === '1';
  const { t } = useTranslation();
  const product = useSellerProduct(id, isNew);
  const shop = useMyShop();
  const query = product.isError ? product : shop;

  if (product.data && shop.data) {
    return <ProductEditor product={product.data} shop={shop.data} isNew={isNew} />;
  }
  return (
    <SimplePage title={t(isNew ? 'catalog.newTitle' : 'catalog.editTitle')} flush>
      <OfflineBanner />
      {!query.isError && (product.isPending || shop.isPending) ? (
        <Block>
          <Skeleton height={28} width="60%" />
          <Skeleton height={120} />
        </Block>
      ) : (
        <ErrorState
          message={errorMessage(query.error, t)}
          onRetry={() => {
            void product.refetch();
            void shop.refetch();
          }}
        />
      )}
    </SimplePage>
  );
}
