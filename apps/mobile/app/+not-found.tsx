import { APP_NAME } from '@xatu/config/brand';
import { Button } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SimplePage } from '../src/components/SimplePage';
import { EmptyState } from '../src/components/States';

/** An old or mistyped link: say so and offer the way home, instead of the framework's own page. */
export default function NotFoundScreen() {
  const { t } = useTranslation();
  return (
    <SimplePage title={APP_NAME}>
      <EmptyState
        art="search"
        title={t('states.notFoundTitle')}
        body={t('states.notFoundBody')}
        action={<Button label={t('states.goHome')} onPress={() => router.replace('/' as never)} />}
      />
    </SimplePage>
  );
}
