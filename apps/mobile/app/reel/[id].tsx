import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ReelDetail } from '../../src/features/reels/ReelsFeed';
import { consumeLink } from '../../src/lib/pendingLink';

/** One reel. Shared links (/r/<id>) open this too. */
export default function ReelScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  useEffect(() => {
    // A shared link that waited for sign-in has now opened: don't open it again.
    consumeLink(`/r/${id.toLowerCase()}`);
  }, [id]);
  return <ReelDetail id={id} />;
}
