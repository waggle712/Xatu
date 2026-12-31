import type { AuthSession, Language, Me } from '@xatu/shared';
import { create } from 'zustand';
import { identifyUser, resetAnalytics } from '../lib/analytics';
import { clearQueryCache } from '../lib/queryClient';
import { setLanguage } from '../lib/i18n';
import { setSentryUser } from '../lib/sentry';
import { readSecure, writeSecure } from '../lib/secure';
import { clearPendingLink } from '../lib/pendingLink';
import { clearScheduledDeletion } from '../features/privacy/scheduled';
import { clearChatBoxes } from '../features/shopchat/outbox';
import { rotateDeviceId } from '../features/reels/deviceId';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface SessionState {
  status: Status;
  user: Me | null;
  accessToken: string | null;
  accessTokenExpiresAt: number;
  language: Language;
  /** True once the person picked a language on the welcome screen (or a saved one exists). */
  languageChosen: boolean;
  /** Looking around without an account. Says nothing while signed in. */
  guest: boolean;

  restore: () => Promise<void>;
  signIn: (session: AuthSession) => Promise<void>;
  updateTokens: (session: AuthSession) => Promise<void>;
  signOut: () => Promise<void>;
  chooseLanguage: (language: Language) => Promise<void>;
  /** "Browse as guest". `remember` is off for a shared link: the welcome page still comes later. */
  browse: (remember?: boolean) => void;
}

export const useSession = create<SessionState>((set) => ({
  guest: false,
  status: 'loading',
  user: null,
  accessToken: null,
  accessTokenExpiresAt: 0,
  language: 'en',
  languageChosen: false,

  /** On app start: show the cached user straight away; the API client refreshes tokens on demand. */
  restore: async () => {
    const [refreshToken, userJson, language, guest] = await Promise.all([
      readSecure('refreshToken'),
      readSecure('user'),
      readSecure('language'),
      readSecure('guest'),
    ]);
    let user: Me | null;
    try {
      user = userJson ? (JSON.parse(userJson) as Me) : null;
    } catch {
      user = null;
    }
    // Someone signed in before the choice was saved on the phone keeps their account's language.
    const chosen = language ?? user?.language;
    if (chosen === 'ta' || chosen === 'en') {
      setLanguage(chosen);
      set({ language: chosen, languageChosen: true });
    }
    if (refreshToken && user) setSentryUser(user.id);
    set((s) => ({
      status: refreshToken && user ? 'signedIn' : 'signedOut',
      user,
      // A shared link may have opened the app as a guest before this finished.
      guest: s.guest || guest === '1',
    }));
  },

  signIn: async (session) => {
    clearScheduledDeletion(); // a notice left from another account's deletion
    identifyUser(session.user.id, session.user.language);
    setSentryUser(session.user.id);
    await writeSecure('refreshToken', session.refreshToken);
    await writeSecure('user', JSON.stringify(session.user));
    set({
      status: 'signedIn',
      user: session.user,
      accessToken: session.accessToken,
      accessTokenExpiresAt: Date.parse(session.accessTokenExpiresAt),
    });
  },

  updateTokens: async (session) => {
    await writeSecure('refreshToken', session.refreshToken);
    await writeSecure('user', JSON.stringify(session.user));
    set({
      user: session.user,
      accessToken: session.accessToken,
      accessTokenExpiresAt: Date.parse(session.accessTokenExpiresAt),
    });
  },

  signOut: async () => {
    // Credentials first: nothing below may leave the phone signed in if it fails.
    set({
      status: 'signedOut',
      user: null,
      accessToken: null,
      accessTokenExpiresAt: 0,
      guest: false, // back to the welcome page
    });
    try {
      await writeSecure('refreshToken', null);
      await writeSecure('user', null);
      await writeSecure('loginKey', null);
      await writeSecure('guest', null);
    } finally {
      clearPendingLink();
      // The reels device id must not link this account to the next one on this phone.
      await rotateDeviceId();
      resetAnalytics();
      setSentryUser(null);
      await clearChatBoxes().catch(() => undefined);
      await clearQueryCache().catch(() => undefined);
    }
  },

  chooseLanguage: async (language) => {
    setLanguage(language);
    set({ language, languageChosen: true });
    await writeSecure('language', language);
  },

  browse: (remember = true) => {
    set({ guest: true });
    if (remember) void writeSecure('guest', '1').catch(() => undefined);
  },
}));
