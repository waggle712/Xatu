import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** This close to the last message counts as reading the newest ones. */
const NEAR_END = 80;
/** How often, and how many times, to look whether the list got to its place. */
const CHECK_MS = 50;
const CHECKS = 10;
/** Sizes from different events differ by rounding. */
const same = (a: number, b: number) => Math.abs(a - b) <= 1;

interface Scroller {
  scrollTo(to: { y: number; animated: boolean }): void;
  scrollToEnd(how: { animated: boolean }): void;
}

type Place = 'end' | number;

/**
 * Keeps a list of messages where the reader left it. Reading the newest ones, it follows every
 * change: a message in or out, a photo that loads, the keyboard opening. Reading older ones, it
 * never moves, and `away` says so for a "newest" button.
 *
 * Android can run a scroll command before it lays out the change that asked for it; the list then
 * stays where it was. So after each move this looks at where the list really is, and asks again.
 */
export function useStickToEnd(scroll: RefObject<Scroller | null>) {
  const [away, setAway] = useState(false);
  const at = useRef({ offset: 0, content: 0, viewport: 0, stick: true, addingAbove: false });
  const move = useRef<{ to: Place; timer: ReturnType<typeof setTimeout> } | null>(null);

  const { stop, ...handlers } = useMemo(() => {
    const s = at.current;

    const stop = () => {
      if (move.current) clearTimeout(move.current.timer);
      move.current = null;
    };
    const arrived = (to: Place) => {
      const end = Math.max(0, s.content - s.viewport);
      return same(s.offset, to === 'end' ? end : Math.min(to, end));
    };
    const go = (to: Place, checks = CHECKS) => {
      stop();
      if (to === 'end') scroll.current?.scrollToEnd({ animated: false });
      else scroll.current?.scrollTo({ y: to, animated: false });
      if (checks === 0) return;
      const timer = setTimeout(() => (arrived(to) ? stop() : go(to, checks - 1)), CHECK_MS);
      move.current = { to, timer };
    };
    const follow = () => {
      if (s.stick) go('end');
    };

    return {
      stop,
      toEnd: () => {
        s.stick = true;
        setAway(false);
        follow();
      },
      /** Call just before older messages are put above the ones on screen. */
      addAbove: () => {
        s.addingAbove = true;
      },
      /** The reader takes over. */
      onScrollBeginDrag: stop,
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        s.offset = contentOffset.y;
        // The page changed size, the reader did not move: the two handlers below answer that.
        if (!same(contentSize.height, s.content) || !same(layoutMeasurement.height, s.viewport))
          return;
        if (move.current) {
          if (!arrived(move.current.to)) return;
          stop();
        }
        const left = contentSize.height - contentOffset.y - layoutMeasurement.height;
        s.stick = left < NEAR_END;
        setAway(!s.stick);
      },
      onLayout: (e: LayoutChangeEvent) => {
        s.viewport = e.nativeEvent.layout.height;
        follow();
      },
      onContentSizeChange: (_width: number, height: number) => {
        const grown = height - s.content;
        s.content = height;
        if (s.addingAbove) {
          s.addingAbove = false;
          go(s.offset + grown);
        } else {
          follow();
        }
      },
    };
  }, [scroll]);

  useEffect(() => stop, [stop]);

  return { away, ...handlers };
}
