import { useTranslation } from 'react-i18next';
import { Screen } from '../src/components/Screen';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { OfflineBanner } from '../src/components/States';
import { FollowedMakers } from '../src/features/social/FollowedMakers';

/** Profile → Following: makers the buyer follows (public shops only), newest first. */
export default function FollowingScreen() {
  const { t } = useTranslation();
  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader title={t('social.followingTitle')} />
      <OfflineBanner />
      <FollowedMakers />
    </Screen>
  );
}
