import { handleIncomingLink } from '../src/lib/pendingLink';
import { useSession } from '../src/store/session';

/**
 * Every link that opens the app (https universal links / App Links and varor://, plus xatu:// from before the rename) comes through
 * here. The allowlist and the "open after sign-in" logic live in src/lib/pendingLink.ts. A shared
 * page needs no account: someone signed out sees it as a guest.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    const screen = handleIncomingLink(path, initial);
    const { status, guest, browse } = useSession.getState();
    if (!screen || screen === '/' || status === 'signedIn' || guest) return screen;
    browse(false);
    // With the welcome page open, the root stack puts Home below the page (see useEntrance).
    return initial ? screen : null;
  } catch {
    return initial ? '/' : null;
  }
}
