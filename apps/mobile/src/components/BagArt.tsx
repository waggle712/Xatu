import { useTheme } from '@xatu/ui';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export type BagArtKind =
  | 'bag'
  | 'heart'
  | 'search'
  | 'orders'
  | 'offline'
  | 'error'
  | 'chat'
  | 'shop'
  | 'bell'
  | 'pin'
  | 'photo'
  | 'money'
  | 'done';

/** What the bag carries, drawn on its front (a 40 × 40 area). */
const FRONT: Record<Exclude<BagArtKind, 'bag' | 'offline' | 'error'>, string> = {
  heart:
    'M20 31C12 25 7 20.5 7 15.5A6.5 6.5 0 0 1 20 13A6.5 6.5 0 0 1 33 15.5C33 20.5 28 25 20 31Z',
  search: 'M18 28A10 10 0 1 0 18 8A10 10 0 1 0 18 28M25.5 25.5L34 34',
  orders: 'M9 13H31M9 20H31M9 27H23',
  chat: 'M7 10H33V26H19L12 32V26H7Z',
  shop: 'M8 18V32H32V18M6 18L9 8H31L34 18A4.6 4.6 0 0 1 24.7 18A4.6 4.6 0 0 1 15.3 18A4.6 4.6 0 0 1 6 18M16 32V25H24V32',
  bell: 'M10 27H30L27.5 23V17A7.5 7.5 0 0 0 12.5 17V23ZM17.5 31.5A3 3 0 0 0 22.5 31.5',
  pin: 'M20 34S9 25 9 16.5A11 11 0 0 1 31 16.5C31 25 20 34 20 34M20 20A3.5 3.5 0 1 0 20 13A3.5 3.5 0 1 0 20 20',
  photo: 'M7 13H13L16 9H24L27 13H33V31H7ZM20 27A5.5 5.5 0 1 0 20 16A5.5 5.5 0 1 0 20 27',
  money: 'M12 9H29M12 15.5H29M12 9H17C26 9 26 21.5 17 21.5H12L24 33',
  done: 'M9 21L17 29L32 12',
};

/**
 * The drawings for empty, error and offline pages. All of them are the bag from the logo: what it
 * holds, or the state it is in, says what the page is about.
 */
export function BagArt({ kind, size = 132 }: { kind: BagArtKind; size?: number }) {
  const { colors: c } = useTheme();
  const tipped = kind === 'error';
  const faded = kind === 'offline' || kind === 'bag';
  return (
    <Svg width={size} height={size * 0.86} viewBox="0 0 140 120" accessible={false}>
      <Path d="M14 109H126" stroke={c.line} strokeWidth={3} strokeLinecap="round" />
      <G transform={tipped ? 'rotate(-14 34 108)' : undefined}>
        <Path
          d="M50 50C50 14 90 14 90 50"
          stroke={c.ink}
          strokeWidth={4.5}
          strokeLinecap="round"
          fill="none"
        />
        <Rect
          x={30}
          y={46}
          width={80}
          height={62}
          rx={10}
          fill={faded ? 'transparent' : c.coral}
          stroke={faded ? c.coral : 'none'}
          strokeWidth={faded ? 3.5 : 0}
          strokeDasharray={kind === 'offline' ? '7 7' : undefined}
        />
        {kind === 'error' ? (
          <G stroke={c.onCoral} strokeWidth={4.5} strokeLinecap="round">
            <Path d="M70 61V79" />
            <Circle cx={70} cy={92} r={0.8} />
          </G>
        ) : kind === 'offline' ? (
          <G stroke={c.ink} strokeWidth={3.6} strokeLinecap="round" fill="none">
            <Path d="M52 74A26 26 0 0 1 88 74M60 83A14 14 0 0 1 80 83" />
            <Circle cx={70} cy={93} r={1} />
          </G>
        ) : kind === 'bag' ? null : (
          <Path
            d={FRONT[kind]}
            transform="translate(48 56)"
            stroke={c.onCoral}
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        )}
      </G>
    </Svg>
  );
}
