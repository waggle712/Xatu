import { type RefObject, useMemo, useRef, useState } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/** This close to the last message counts as reading the newest ones. */
const NEAR_END = 80;
/** Sizes from different events differ by rounding. */
const same = (a: number, b: number) => Math.abs(a - b) <= 1;

interface Scroller {
  scrollTo(to: { y: number; animated: boolean }): void;
  scrollToEnd(how: { animated: boolean }): void;
}

/**
 * Keeps a list of messages where the reader left it. Reading the newest ones, it follows every
 * change: a message in or out, a photo that loads, the keyboard opening. Reading older ones, it
 * never moves, and `away` says so for a "newest" button.
 */
export function useStickToEnd(scroll: RefObject<Scroller | null>) {
  const [away, setAway] = useState(false);
  const at = useRef({ offset: 0, content: 0, viewport: 0, stick: true, addingAbove: false });

  const handlers = useMemo(() => {
    const s = at.current;
    const follow = () => {
      if (s.stick) scroll.current?.scrollToEnd({ animated: false });
    };
    return {
      toEnd: () => {
        s.stick = true;
        setAway(false);
        follow();
      },
      /** Call just before older messages are put above the ones on screen. */
      addAbove: () => {
        s.addingAbove = true;
      },
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        s.offset = contentOffset.y;
        // The page changed size, the reader did not move: the two handlers below answer that.
        if (!same(contentSize.height, s.content) || !same(layoutMeasurement.height, s.viewport))
          return;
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
          scroll.current?.scrollTo({ y: s.offset + grown, animated: false });
        } else {
          follow();
        }
      },
    };
  }, [scroll]);

  return { away, ...handlers };
}
