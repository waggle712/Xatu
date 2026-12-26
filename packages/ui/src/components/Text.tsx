import { isValidElement, type ReactNode } from 'react';
import {
  type StyleProp,
  StyleSheet,
  Text as RNText,
  type TextProps as RNTextProps,
  type TextStyle,
} from 'react-native';
import type { ColorToken, TypeStyleName } from '../tokens.ts';
import { fontFor, type FontWeight, hasTamil, tamilSize } from '../theme.ts';
import { useTheme } from '../ThemeProvider.tsx';

export interface TextProps extends RNTextProps {
  variant?: TypeStyleName;
  color?: ColorToken;
  /** Heavier or lighter than the variant's own weight. */
  weight?: FontWeight;
}

/** The words inside, however they are nested, to tell Tamil from English. */
function plainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plainText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return plainText(node.props.children);
  return '';
}

/** Brand text: Figtree, or Noto Sans Tamil when the words are Tamil. Follows the phone's text size. */
export function Text({
  variant = 'body',
  color = 'ink',
  weight,
  style,
  children,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const t = theme.type[variant];
  const text = plainText(children);
  const base = {
    fontFamily: fontFor(weight ?? t.fontWeight, text),
    fontSize: t.fontSize as number,
    lineHeight: t.lineHeight as number,
    letterSpacing: t.letterSpacing as number,
    color: theme.colors[color],
  };
  if (!hasTamil(text)) {
    return (
      <RNText {...rest} style={[base, style]}>
        {children}
      </RNText>
    );
  }
  const flat = StyleSheet.flatten([base, style] as StyleProp<TextStyle>) ?? base;
  return (
    <RNText
      {...rest}
      style={[
        base,
        style,
        tamilSize(flat.fontSize ?? base.fontSize, flat.lineHeight ?? base.lineHeight),
        { letterSpacing: 0 },
      ]}
    >
      {children}
    </RNText>
  );
}
