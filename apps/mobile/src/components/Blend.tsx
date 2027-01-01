import { useId } from 'react';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * A strip of colour that is full at one edge and gone at the other, so two parts of a page run into
 * each other without a line. It lies over its parent's edge and never takes a touch.
 */
export function Blend({
  color,
  size,
  from,
}: {
  color: string;
  /** How far it reaches in from its edge. */
  size: number;
  /** The edge where the colour is full. */
  from: 'top' | 'bottom' | 'left' | 'right';
}) {
  const id = useId();
  const across = from === 'left' || from === 'right';
  const full = from === 'bottom' || from === 'right' ? '1' : '0';
  const gone = full === '1' ? '0' : '1';
  return (
    <Svg
      pointerEvents="none"
      style={{
        position: 'absolute',
        // A point over the edge: rounding could leave a line of the photo there.
        [from]: -1,
        ...(across ? { top: 0, bottom: 0 } : { left: 0, right: 0 }),
      }}
      width={across ? size + 1 : '100%'}
      height={across ? '100%' : size + 1}
      viewBox="0 0 10 10"
      preserveAspectRatio="none"
    >
      <Defs>
        {/* Eased steps: a straight ramp shows a line where it ends. */}
        <LinearGradient
          id={id}
          x1={across ? full : '0'}
          y1={across ? '0' : full}
          x2={across ? gone : '0'}
          y2={across ? '0' : gone}
        >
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
