import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../src/components/States';
import { usePublicProduct } from '../../src/features/catalog/api';
import { CustomiseForm } from '../../src/features/customise/CustomiseForm';
import { useServerFlag } from '../../src/features/flags/api';
import { ApiRequestError } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';

/** "Customise this product" for one product (its id). */
export default function CustomiseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const product = usePublicProduct(id);
  const on = useServerFlag('custom_products');
  const gone = product.error instanceof ApiRequestError && product.error.status === 404;
  const settings = product.data?.customise;
  return (
    <Screen edges={['top', 'bottom']}>
      <BackButton />
      <OfflineBanner />
      {product.isPending ? (
        <LoadingState />
      ) : product.isError && !gone && !product.data ? (
        <ErrorState
          message={errorMessage(product.error, t)}
          onRetry={() => void product.refetch()}
        />
      ) : !product.data || !settings || !on || !product.data.maker.acceptingOrders ? (
        <EmptyState title={t('customise.title')} body={t('customise.notAvailable')} />
      ) : (
        <CustomiseForm
          product={product.data}
          settings={settings}
          onPriceChanged={() => void product.refetch()}
        />
      )}
    </Screen>
  );
}
