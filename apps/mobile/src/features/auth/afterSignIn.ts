import type { AnalyticsEventProps, AuthSession } from '@xatu/shared';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { track } from '../../lib/analytics';
import { useSession } from '../../store/session';

/** Why someone is asked to sign in: the phone page says it in words (v.guest.why). */
export type SignInReason = AnalyticsEventProps<'sign_in_asked'>['reason'];

/** What a guest was about to do: open a page, or use the button with this name. */
type Purpose = { reason: SignInReason; path: string } | { reason: SignInReason; button: string };

const NAME_PAGE = '/your-name';
/** Someone who comes back to the sign-in much later gets no surprise action. */
const MAX_AGE_MS = 30 * 60_000;

let asked: (Purpose & { at: number }) | null = null;
// The pages to see right after sign-in, in order.
let next: string[] = [];
/** The button that carries on by itself, once the pages after sign-in are done. */
const useWaitingButton = create<{ button: string | null }>(() => ({ button: null }));

/**
 * Opens sign-in. With a purpose, the person goes on with it afterwards: the page opens, or the
 * button they had tapped does its work (see useResume). Without one they simply come back.
 */
export function askSignIn(purpose: Purpose | null = null): void {
  asked = purpose ? { ...purpose, at: Date.now() } : null;
  next = [];
  useWaitingButton.setState({ button: null });
  if (purpose) track('sign_in_asked', { reason: purpose.reason });
  router.push('/phone');
}

/** Opens a page that belongs to an account; a guest signs in first and then lands on it. */
export function openSignedIn(path: string, reason: SignInReason): void {
  if (useSession.getState().status === 'signedIn') router.push(path as never);
  else askSignIn({ reason, path });
}

export const signInReason = (): SignInReason | null => asked?.reason ?? null;

/** Where a guest is, so the page can be opened again when the consent page took its place. */
let place: string | null = null;
export function notePlace(path: string): void {
  place = path;
}

/** On sign-out: nothing that waited may happen in the next person's account. */
export function forgetPurpose(): void {
  asked = null;
  place = null;
  next = [];
  useWaitingButton.setState({ button: null });
}

/**
 * Called with the new session, before it is stored. A new account is asked for a name once. Then
 * comes what the person was about to do; a new person who was not looking around yet sees the
 * location page instead.
 */
export function decideAfterSignIn({ isNewUser, user }: AuthSession, now = Date.now()): void {
  if (asked && now - asked.at > MAX_AGE_MS) asked = null;
  next = isNewUser && !user.name ? [NAME_PAGE] : [];
  if (asked && 'path' in asked) next.push(asked.path);
  else if (asked && place && user.consentRequired) next.push(place);
  else if (!asked && isNewUser && !useSession.getState().guest) next.push('/location');
}

/** The next page, or null. After the last one the button that was tapped may carry on. */
export function takeNextRoute(): string | null {
  const route = next.shift() ?? null;
  if (route !== NAME_PAGE && next.length === 0) {
    if (asked && 'button' in asked) useWaitingButton.setState({ button: asked.button });
    asked = null;
  }
  return route;
}

/**
 * For a button that needs an account: `run` happens once after a sign-in that this button asked
 * for. The same button can be on several pages in the stack; only one of them carries on.
 */
export function useResume(button: string, run: () => void): void {
  const mine = useWaitingButton((s) => s.button === button);
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!mine || useWaitingButton.getState().button !== button) return;
    useWaitingButton.setState({ button: null });
    latest.current();
  }, [mine, button]);
}
