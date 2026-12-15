import { randomInt } from 'node:crypto';
import { LEGAL_VERSIONS } from '@xatu/shared';
import { expectStatus } from './http.ts';

export interface SignedIn {
  userId: string;
  phone: string;
  token: string;
  refreshToken: string;
}

const used = new Set<string>();

/** A phone number no other test used: +91 9xxxxxxxxx. */
export function newPhone(): string {
  for (;;) {
    const phone = `+919${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`;
    if (!used.has(phone)) {
      used.add(phone);
      return phone;
    }
  }
}

/** The local stack's development sign-in token (refused by any production build). */
export const devIdToken = (phone: string) => `dev|${phone}|123456`;

/** Signs a person in with their phone, accepting the terms and privacy policy as the app does. */
export async function signIn(phone = newPhone()): Promise<SignedIn> {
  const res = await expectStatus<{
    accessToken: string;
    refreshToken: string;
    user: { id: string };
  }>(200, 'POST', '/auth/session', {
    body: {
      firebaseIdToken: devIdToken(phone),
      language: 'en',
      consents: [
        { purpose: 'terms', granted: true, version: LEGAL_VERSIONS.terms },
        { purpose: 'privacy', granted: true, version: LEGAL_VERSIONS.privacy },
      ],
    },
  });
  return { userId: res.user.id, phone, token: res.accessToken, refreshToken: res.refreshToken };
}
