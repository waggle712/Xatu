import { useTranslation } from 'react-i18next';
import { Placeholder } from '../../src/components/Placeholder';
import { ExploreScreen } from '../../src/features/discovery/ExploreScreen';
import { useFeatureFlag } from '../../src/lib/analytics';

export default function DiscoverScreen() {
  const { t } = useTranslation();
  // Search results open product pages, which need `catalog` too.
  const discovery = useFeatureFlag('discovery');
  const catalog = useFeatureFlag('catalog');
  if (discovery && catalog) return <ExploreScreen />;
  return <Placeholder title={t('discover.title')} body={t('discover.comingSoon')} />;
}
