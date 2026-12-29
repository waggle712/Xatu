import { ThemeProvider } from '@xatu/ui';
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Platform, Text } from 'react-native';
import { KeyboardRoom, keyboardBehavior } from '../KeyboardRoom';

const wrap = (ui: ReactNode) => <ThemeProvider>{ui}</ThemeProvider>;

afterEach(() => jest.restoreAllMocks());

/** Android, 30 Dec 2026: the chat's message box stayed underneath the keyboard. */
it('makes room for the keyboard on Android, which no longer shrinks the page itself', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  expect(keyboardBehavior(false)).toBe('padding');
  expect(keyboardBehavior(true)).toBe('padding');
});

it('leaves a scrolling page on iPhone to the scroll view, so the room is not made twice', () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  expect(keyboardBehavior(false)).toBe('padding');
  expect(keyboardBehavior(true)).toBeUndefined();
});

it('shows what is inside', async () => {
  await render(
    wrap(
      <KeyboardRoom>
        <Text>message box</Text>
      </KeyboardRoom>,
    ),
  );
  expect(screen.getByText('message box')).toBeOnTheScreen();
});
