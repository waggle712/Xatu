import { useTheme } from '@xatu/ui';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

const THUMB = 28;
const REACH = 48;

/**
 * Two handles on one line, for a "from" and a "to". The handles cannot pass each other. Screen
 * readers move each handle a step at a time.
 */
export function RangeSlider({
  max,
  step,
  from,
  to,
  onChange,
  labels,
  text,
}: {
  max: number;
  step: number;
  from: number;
  to: number;
  onChange: (from: number, to: number) => void;
  labels: { from: string; to: string };
  /** A value in words, such as "₹300". */
  text: (value: number) => string;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const track = Math.max(1, width - THUMB);
  const place = (value: number) => (Math.min(value, max) / max) * track;
  const thumb = (which: 'from' | 'to') => {
    const low = which === 'from' ? 0 : Math.min(from + step, max);
    const high = which === 'from' ? Math.max(0, Math.min(to, max) - step) : max;
    return (
      <Thumb
        value={Math.min(which === 'from' ? from : to, max)}
        perPoint={max / track}
        step={step}
        low={low}
        high={high}
        left={place(which === 'from' ? from : to)}
        label={labels[which]}
        text={text(which === 'from' ? from : to)}
        onMove={(v) => (which === 'from' ? onChange(v, to) : onChange(from, v))}
      />
    );
  };
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: REACH, justifyContent: 'center' }}
    >
      <View
        style={{
          height: 4,
          marginHorizontal: THUMB / 2,
          borderRadius: 2,
          backgroundColor: theme.colors.line,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: THUMB / 2 + place(from),
          width: Math.max(0, place(to) - place(from)),
          height: 4,
          borderRadius: 2,
          backgroundColor: theme.colors.brand,
        }}
      />
      {width > 0 ? (
        <>
          {thumb('from')}
          {thumb('to')}
        </>
      ) : null}
    </View>
  );
}

function Thumb({
  value,
  perPoint,
  step,
  low,
  high,
  left,
  label,
  text,
  onMove,
}: {
  value: number;
  /** How much one point of finger movement is worth. */
  perPoint: number;
  step: number;
  low: number;
  high: number;
  left: number;
  label: string;
  text: string;
  onMove: (value: number) => void;
}) {
  const theme = useTheme();
  const start = useRef(value);
  const set = (v: number) => {
    const next = Math.max(low, Math.min(high, Math.round(v / step) * step));
    if (next !== value) onMove(next);
  };
  const pan = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-3, 3])
    .failOffsetY([-14, 14])
    .onStart(() => {
      start.current = value;
    })
    .onUpdate((e) => set(start.current + e.translationX * perPoint));
  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          set(value + (e.nativeEvent.actionName === 'increment' ? step : -step))
        }
        style={{
          position: 'absolute',
          left: left - (REACH - THUMB) / 2,
          width: REACH,
          height: REACH,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: THUMB,
            height: THUMB,
            borderRadius: THUMB / 2,
            borderWidth: 2,
            borderColor: theme.colors.brand,
            backgroundColor: theme.colors.surfaceRaised,
          }}
        />
      </View>
    </GestureDetector>
  );
}
