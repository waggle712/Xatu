import {
  type Colors,
  darkColors,
  lightColors,
  radius,
  space,
  typeScale,
  type TypeStyleName,
} from './tokens.ts';

export type FontWeight = 400 | 500 | 600 | 700 | 800;

/**
 * Font family names as loaded by the app (useFonts keys from @expo-google-fonts): Figtree for
 * English, Noto Sans Tamil for Tamil. React Native has no font fallback lists, so the family is
 * chosen from the text itself (see fontFor).
 */
export const fontFamilies = {
  latin: {
    400: 'Figtree_400Regular',
    500: 'Figtree_500Medium',
    600: 'Figtree_600SemiBold',
    700: 'Figtree_700Bold',
    800: 'Figtree_800ExtraBold',
  },
  tamil: {
    400: 'NotoSansTamil_400Regular',
    500: 'NotoSansTamil_500Medium',
    600: 'NotoSansTamil_600SemiBold',
    700: 'NotoSansTamil_700Bold',
    800: 'NotoSansTamil_700Bold',
  },
} as const;

const TAMIL = /[\u0B80-\u0BFF]/;

export const hasTamil = (text: string | undefined): boolean => !!text && TAMIL.test(text);

/** The font for a weight and the text it will show. Also for text boxes, which have no variant. */
export const fontFor = (weight: FontWeight, text?: string): string =>
  (hasTamil(text) ? fontFamilies.tamil : fontFamilies.latin)[weight];

/**
 * Tamil letters are wider and taller than Latin ones at the same size: set at the English size,
 * a long word can be wider than the line and the phone breaks it in the middle. Tamil is set a
 * little smaller (headings more so) with the line height its vowel signs need. Never under 12.
 */
export function tamilSize(fontSize: number, lineHeight: number) {
  const size = fontSize >= 20 ? Math.round(fontSize * 0.82) : Math.max(12, fontSize - 1);
  return { fontSize: size, lineHeight: Math.max(lineHeight, Math.round(size * 1.5)) };
}

export function pickFontFamily(style: TypeStyleName, text?: string): string {
  return fontFor(typeScale[style].fontWeight, text);
}

export interface Theme {
  scheme: 'light' | 'dark';
  colors: Colors;
  space: typeof space;
  radius: typeof radius;
  type: typeof typeScale;
  /** Minimum touch target in px. */
  touchTarget: 48;
  shadowCard: {
    shadowColor: string;
    shadowOpacity: number;
    shadowRadius: number;
    shadowOffset: { width: number; height: number };
    elevation: number;
  };
}

export function buildTheme(scheme: 'light' | 'dark'): Theme {
  return {
    scheme,
    colors: scheme === 'dark' ? darkColors : lightColors,
    space,
    radius,
    type: typeScale,
    touchTarget: 48,
    shadowCard: {
      shadowColor: lightColors.ink,
      shadowOpacity: scheme === 'dark' ? 0 : 0.08,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: scheme === 'dark' ? 0 : 3,
    },
  };
}
