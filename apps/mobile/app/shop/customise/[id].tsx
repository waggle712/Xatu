import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { BackButton } from '../../../src/components/BackButton';
import { Screen } from '../../../src/components/Screen';
import { ErrorState, LoadingState, OfflineBanner } from '../../../src/components/States';
import { useSellerProduct } from '../../../src/features/catalog/api';
import { SettingsEditor } from '../../../src/features/customise/SettingsEditor';
import { errorMessage } from '../../../src/lib/errors';

/** Custom order settings for one of the maker's products (its id). */
export default function CustomiseSettingsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const product = useSellerProduct(id, false);
  return (
    <Screen edges={['top', 'bottom']}>
      <BackButton />
      <OfflineBanner />
      {product.isPending ? (
        <LoadingState />
      ) : product.isError || !product.data ? (
        <ErrorState
          message={errorMessage(product.error, t)}
          onRetry={() => void product.refetch()}
        />
      ) : (
        <SettingsEditor product={product.data} />
      )}
    </Screen>
  );
}
