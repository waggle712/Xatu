import { VAROR_MARK, VAROR_WORD } from '@xatu/config/logo';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTheme } from '../ThemeProvider.tsx';

export { VAROR_MARK, VAROR_WORD };

export interface LogoProps {
  height?: number;
  /** On dark green panels and photographs the crane is cream instead of green. */
  onDark?: boolean;
}

export function VarorMark({ height = 40, onDark }: LogoProps) {
  const { colors: c, scheme } = useTheme();
  const body = onDark || scheme === 'dark' ? c.onPlum : c.ink;
  return (
    <Svg width={height * VAROR_MARK.ratio} height={height} viewBox={VAROR_MARK.viewBox}>
      <Path d={VAROR_MARK.ring} fill={c.brandFill} />
      <Path d={VAROR_MARK.belly} fill={c.brandFill} />
      <Path d={VAROR_MARK.body} fill={body} />
      <Path d={VAROR_MARK.eye} fill={body} />
      <Rect {...VAROR_MARK.bag} fill={c.coral} />
    </Svg>
  );
}

export function VarorWord({ height = 20, onDark }: LogoProps) {
  const { colors: c, scheme } = useTheme();
  return (
    <Svg width={height * VAROR_WORD.ratio} height={height} viewBox={VAROR_WORD.viewBox}>
      <Path
        d={VAROR_WORD.path}
        stroke={onDark || scheme === 'dark' ? c.onPlum : c.ink}
        strokeWidth={VAROR_WORD.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
