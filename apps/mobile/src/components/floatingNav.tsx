import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Platform } from 'react-native';
import {
  type SharedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** The bottom menu floats over the page: open, and small while the page is read. */
export const NAV_HEIGHT = 62;
export const NAV_HEIGHT_SMALL = 50;
export const NAV_SPRING = { stiffness: 320, damping: 32, mass: 0.9 };

/** How far the menu stands above the bottom of the screen. */
export function navBottom(inset: number, os: string = Platform.OS): number {
  // The iPhone's home bar is thin and may lie close under it; Android's own buttons may not.
  return Math.max(os === 'ios' ? inset - 14 : inset + 8, 12);
}

/** How far the page must move one way before the menu changes. */
const TURN = 24;

/**
 * The menu gets small while going down a page and opens again on the way up and at the top.
 * `turn` is where the page last turned round; `end` is as far as it scrolls.
 */
export function navAfterScroll(
  { small, turn }: { small: boolean; turn: number },
  y: number,
  end: number,
): { small: boolean; turn: number } {
  if (y <= 0) return { small: false, turn: 0 };
  // Past the end the page springs back: that is not the reader going up.
  if (y >= end) return { small, turn: end };
  if (small) {
    const from = Math.max(turn, y);
    return from - y > TURN ? { small: false, turn: y } : { small, turn: from };
  }
  const from = Math.min(turn, y);
  return y - from > TURN ? { small: true, turn: y } : { small, turn: from };
}

interface FloatingNav {
  /** Room a page leaves free at its end. */
  space: number;
  /** 0 open, 1 small. */
  small: SharedValue<number>;
  isSmall: () => boolean;
  setSmall: (small: boolean) => void;
}

const FloatingNavContext = createContext<FloatingNav | null>(null);

/** Around the pages that have the floating menu. */
export function FloatingNavProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const small = useSharedValue(0);
  const now = useRef(false);
  const space = navBottom(insets.bottom) + NAV_HEIGHT + 12;
  const isSmall = useCallback(() => now.current, []);
  const setSmall = useCallback(
    (next: boolean) => {
      // With reduced motion the menu stays as it is.
      if (now.current === next || reduced) return;
      now.current = next;
      small.value = withSpring(next ? 1 : 0, NAV_SPRING);
    },
    [reduced, small],
  );
  const value = useMemo(
    () => ({ space, small, isSmall, setSmall }),
    [space, small, isSmall, setSmall],
  );
  return <FloatingNavContext.Provider value={value}>{children}</FloatingNavContext.Provider>;
}

export const useFloatingNav = () => useContext(FloatingNavContext);

/** Room to leave at the end of a page for the floating menu; 0 on pages without it. */
export const useNavSpace = () => useContext(FloatingNavContext)?.space ?? 0;

/** Spread on a page's main list, so the menu gets small while it is read. */
export function useNavScroll() {
  const nav = useContext(FloatingNavContext);
  const turn = useRef(0);
  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!nav) return;
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const next = navAfterScroll(
        { small: nav.isSmall(), turn: turn.current },
        contentOffset.y,
        contentSize.height - layoutMeasurement.height,
      );
      turn.current = next.turn;
      nav.setSmall(next.small);
    },
    [nav],
  );
  return useMemo(
    () => ({
      onScroll,
      scrollEventThrottle: 32,
      scrollIndicatorInsets: { bottom: nav?.space ?? 0 },
    }),
    [nav?.space, onScroll],
  );
}
