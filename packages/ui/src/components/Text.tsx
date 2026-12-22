import { Text as RNText, type TextProps as RNTextProps, StyleSheet } from 'react-native';
import { type ColorToken, type TypeStyleName, typeScale } from '../tokens.ts';
import { pickFontFamily } from '../theme.ts';
import { useTheme } from '../ThemeProvider.tsx';

export interface TextProps extends RNTextProps {
  variant?: TypeStyleName;
  color?: ColorToken;
}

/** Brand text. Picks Fraunces / Noto Serif Tamil / Hind Madurai and respects the phone's text size. */
export function Text({ variant = 'body', color = 'ink', style, children, ...rest }: TextProps) {
  const theme = useTheme();
  const t = theme.type[variant];
  const plain = typeof children === 'string' ? children : undefined;
  const base = [
    {
      fontFamily: pickFontFamily(variant, plain),
      fontSize: t.fontSize,
      lineHeight: t.lineHeight,
      color: theme.colors[color],
    },
    style,
  ];
  return (
    <RNText {...rest} style={[base, tamilHeadingFit(variant, plain, base)]}>
      {children}
    </RNText>
  );
}

const TAMIL = /[\u0B80-\u0BFF]/;

/**
 * Tamil words are long and the Tamil serif is wide: at heading sizes a single word can be wider
 * than the line, and the phone then breaks it mid-word. Large Tamil headings are set 20% smaller
 * (with room for the Tamil line height) so each word fits.
 */
function tamilHeadingFit(
  variant: TypeStyleName,
  text: string | undefined,
  style: RNTextProps['style'],
): { fontSize: number; lineHeight: number } | null {
  if (typeScale[variant].family !== 'display' || !text || !TAMIL.test(text)) return null;
  const flat = StyleSheet.flatten(style) ?? {};
  const size = typeof flat.fontSize === 'number' ? flat.fontSize : 0;
  if (size < 22) return null;
  const fontSize = Math.round(size * 0.8);
  const lineHeight = typeof flat.lineHeight === 'number' ? flat.lineHeight : size * 1.2;
  return {
    fontSize,
    lineHeight: Math.max(Math.round(lineHeight * 0.9), Math.round(fontSize * 1.4)),
  };
}
