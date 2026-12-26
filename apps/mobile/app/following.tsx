import { useTranslation } from 'react-i18next';
import { SimplePage } from '../src/components/SimplePage';
import { OfflineBanner } from '../src/components/States';
import { FollowedMakers } from '../src/features/social/FollowedMakers';

/** Profile → Following: makers the buyer follows (public shops only), newest first. */
export default function FollowingScreen() {
  const { t } = useTranslation();
  return (
    <SimplePage title={t('social.followingTitle')}>
      <OfflineBanner />
      <FollowedMakers />
    </SimplePage>
  );
}
