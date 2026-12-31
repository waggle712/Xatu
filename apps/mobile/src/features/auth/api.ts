import {
  type AuthSession,
  consentVersion,
  type CreateSessionRequest,
  type Me,
  REQUIRED_CONSENTS,
} from '@xatu/shared';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { readSecure } from '../../lib/secure';
import { useSession } from '../../store/session';
import { signOutOfFirebase } from './phone-auth';
import { unregisterPush } from '../notifications/push';

export function createSession(input: CreateSessionRequest): Promise<AuthSession> {
  return apiRequest<AuthSession>('/auth/session', { method: 'POST', body: input, auth: false });
}

/**
 * Signs in and records, in the same step, that the terms and the privacy policy were accepted:
 * the box on the phone number page is ticked before any code is sent. When a newer text exists
 * than the one in this app, nothing is recorded and the consent page asks after sign-in.
 */
export async function signInAgreed(input: CreateSessionRequest): Promise<AuthSession> {
  try {
    return await createSession({
      ...input,
      consents: REQUIRED_CONSENTS.map((purpose) => ({
        purpose,
        granted: true,
        version: consentVersion(purpose),
      })),
    });
  } catch (err) {
    if (err instanceof ApiRequestError && err.code === 'consent_version_outdated')
      return createSession(input);
    throw err;
  }
}

export function fetchMe(): Promise<Me> {
  return apiRequest<Me>('/me');
}

/** Revokes the session on the API (best effort), then clears it on the phone. */
export async function logout(): Promise<void> {
  // While still signed in: this phone stops getting the account's notifications.
  await unregisterPush();
  const refreshToken = await readSecure('refreshToken');
  if (refreshToken) {
    await apiRequest('/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }).catch(
      () => undefined,
    );
  }
  await signOutOfFirebase();
  await useSession.getState().signOut();
}
