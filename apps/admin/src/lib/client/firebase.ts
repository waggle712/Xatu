'use client';

import { getApps, initializeApp } from 'firebase/app';
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const firebaseConfigured = () => !!(config.apiKey && config.projectId && config.appId);

/** Sends the SMS; returns a function that checks the code and gives the Firebase ID token. */
export async function phoneSignIn(
  phoneE164: string,
  recaptchaElementId: string,
): Promise<(otp: string) => Promise<string>> {
  const app = getApps()[0] ?? initializeApp(config);
  const auth = getAuth(app);
  const verifier = new RecaptchaVerifier(auth, recaptchaElementId, { size: 'invisible' });
  const confirmation = await signInWithPhoneNumber(auth, phoneE164, verifier);
  return async (otp: string) => {
    const cred = await confirmation.confirm(otp);
    const token = await cred.user.getIdToken();
    // The console keeps only its own session; Firebase's browser session isn't needed.
    await auth.signOut();
    return token;
  };
}
