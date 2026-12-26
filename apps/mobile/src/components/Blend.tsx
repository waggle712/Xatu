import { useId } from 'react';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * A strip of colour that is full at one edge and gone at the other, so two parts of a page run into
 * each other without a line. It lies over its parent's edge and never takes a touch.
 */
export function Blend({
  color,
  height,
  from,
}: {
  color: string;
  height: number;
  /** The edge where the colour is full. */
  from: 'top' | 'bottom';
}) {
  const id = useId();
  const down = from === 'top';
  return (
    <Svg
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, ...(down ? { top: 0 } : { bottom: 0 }) }}
      width="100%"
      height={height}
      viewBox="0 0 10 10"
      preserveAspectRatio="none"
    >
      <Defs>
        {/* Eased steps: a straight ramp shows a line where it ends. */}
        <LinearGradient id={id} x1="0" y1={down ? '0' : '1'} x2="0" y2={down ? '1' : '0'}>
          <Stop offset="0" stopColor={color} stopOpacity={1} />
          <Stop offset="0.25" stopColor={color} stopOpacity={0.84} />
          <Stop offset="0.5" stopColor={color} stopOpacity={0.5} />
          <Stop offset="0.75" stopColor={color} stopOpacity={0.16} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect width={10} height={10} fill={`url(#${id})`} />
    </Svg>
  );
}
