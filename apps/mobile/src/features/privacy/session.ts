import type { Me, UpdateMeRequest } from '@xatu/shared';
import { useEffect } from 'react';
import { apiRequest } from '../../lib/api';
import { writeSecure } from '../../lib/secure';
import { useSession } from '../../store/session';
import { fetchMe } from '../auth/api';

async function keep(me: Me): Promise<void> {
  // Signed out, or someone else signed in, while the request was on its way.
  const { status, user } = useSession.getState();
  if (status !== 'signedIn' || user?.id !== me.id) return;
  useSession.setState({ user: me });
  await writeSecure('user', JSON.stringify(me));
}

/** Re-reads /me (best effort) so a new policy version shows the consent screen. */
export async function refreshMe(): Promise<void> {
  try {
    await keep(await fetchMe());
  } catch {
    // Offline or signed out: the cached user stays; the API still refuses checkout.
  }
}

/** Saves my name or language on the server and in the session. */
export async function updateMe(change: UpdateMeRequest): Promise<Me> {
  const me = await apiRequest<Me>('/me', { method: 'PATCH', body: change });
  await keep(me);
  return me;
}

/**
 * Notices and messages are written by the server in the account's language, so the language picked
 * in the app has to reach it: right after sign-in, and whenever it is changed in Settings. If the
 * phone is offline it is tried again at the next launch.
 */
export function useLanguageSync(): void {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const saved = useSession((s) => s.user?.language);
  const language = useSession((s) => s.language);
  const chosen = useSession((s) => s.languageChosen);
  useEffect(() => {
    if (signedIn && chosen && saved && saved !== language)
      void updateMe({ language }).catch(() => undefined);
  }, [signedIn, chosen, saved, language]);
}
