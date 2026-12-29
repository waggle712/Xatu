import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

/**
 * Android draws the app behind its bars and no longer shrinks the page for the keyboard, so the page
 * makes the room itself. On iPhone a scrolling page is left to its scroll view, which does the same.
 */
export function keyboardBehavior(scrolls: boolean): 'padding' | undefined {
  if (Platform.OS === 'web') return undefined;
  return Platform.OS === 'ios' && scrolls ? undefined : 'padding';
}

/** Fills the page and keeps the box being typed in, and the button under it, above the keyboard. */
export function KeyboardRoom({
  scrolls = false,
  children,
}: {
  /** The page is one scroll view with `automaticallyAdjustKeyboardInsets` and nothing under it. */
  scrolls?: boolean;
  children: ReactNode;
}) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={keyboardBehavior(scrolls)}>
      {children}
    </KeyboardAvoidingView>
  );
}
