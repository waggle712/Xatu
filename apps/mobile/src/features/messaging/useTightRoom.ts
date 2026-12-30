import { useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, useWindowDimensions } from 'react-native';

/** A page this short (at normal text size) has no room left for messages beside the notes. */
const TIGHT = 400;
/** Anything smaller than a keyboard is a bar or a banner. */
const KEYBOARD = 120;

/**
 * True while the keyboard leaves too little of the page to read a message: small phones and large
 * text. The notes above and below the messages step aside until the keyboard closes. Goes on the
 * view that shrinks for the keyboard.
 */
export function useTightRoom() {
  const { fontScale } = useWindowDimensions();
  const full = useRef(0);
  const [room, setRoom] = useState<{ height: number; typing: boolean } | null>(null);
  const onLayout = useMemo(
    () => (e: LayoutChangeEvent) => {
      const { height } = e.nativeEvent.layout;
      full.current = Math.max(full.current, height);
      setRoom({ height, typing: full.current - height > KEYBOARD });
    },
    [],
  );
  return { tight: !!room?.typing && room.height < TIGHT * Math.max(1, fontScale), onLayout };
}
