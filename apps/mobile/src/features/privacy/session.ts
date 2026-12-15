import { fetchMe } from '../auth/api';
import { writeSecure } from '../../lib/secure';
import { useSession } from '../../store/session';

/** Re-reads /me (best effort) so a new policy version shows the consent screen. */
export async function refreshMe(): Promise<void> {
  try {
    const me = await fetchMe();
    if (useSession.getState().status !== 'signedIn') return;
    useSession.setState({ user: me });
    await writeSecure('user', JSON.stringify(me));
  } catch {
    // Offline or signed out: the cached user stays; the API still refuses checkout.
  }
}
