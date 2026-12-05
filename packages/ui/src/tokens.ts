// GENERATED from docs/brand-kit/tokens.json by scripts/build-tokens.mjs. Do not edit by hand.

export const lightColors = {
  "surface": "#FBF3E9",
  "surfaceRaised": "#FFFBF6",
  "surfaceWarm": "#F3E7D6",
  "ink": "#15251B",
  "inkMuted": "#5D6A60",
  "line": "#E6DBCA",
  "taupe": "#BFB4A4",
  "brand": "#0B3D24",
  "brandFill": "#7A8C4E",
  "onBrand": "#FDF6EC",
  "blush": "#E5ECD2",
  "plum": "#0B3D24",
  "onPlum": "#FDF6EC",
  "marigold": "#0B3D24",
  "onMarigold": "#FDF6EC",
  "sage": "#2F7A3B",
  "sageSoft": "#E4EEDA",
  "gold": "#E3A21A",
  "goldText": "#86601A",
  "critical": "#B83A2E",
  "focusRing": "#7A8C4E",
  "coral": "#E4937E",
  "coralSoft": "#F9E1D8",
  "olive": "#78804E"
} as const;

export const darkColors = {
  "surface": "#0F1A13",
  "surfaceRaised": "#17251C",
  "surfaceWarm": "#1F2E24",
  "ink": "#F4EEE3",
  "inkMuted": "#B7C1B4",
  "line": "#2B3B30",
  "taupe": "#5F6B61",
  "brand": "#A9CC93",
  "brandFill": "#7A8C4E",
  "onBrand": "#0F1A13",
  "blush": "#26381F",
  "plum": "#1B3A27",
  "onPlum": "#F4EEE3",
  "marigold": "#B9D69B",
  "onMarigold": "#0B2416",
  "sage": "#9CCB8A",
  "sageSoft": "#1F3423",
  "gold": "#F2C14E",
  "goldText": "#F2C14E",
  "critical": "#FF8A80",
  "focusRing": "#B9D69B",
  "coral": "#EBA48F",
  "coralSoft": "#3B2721",
  "olive": "#9CA66C"
} as const;

export type ColorToken = keyof typeof lightColors;
export type Colors = Record<ColorToken, string>;

/** 4-based spacing scale. space[4] = 16 is the screen margin. */
export const space = {
  "1": 4,
  "2": 8,
  "3": 12,
  "4": 16,
  "6": 24,
  "8": 32
} as const;

export const radius = {
  "sm": 10,
  "md": 16,
  "lg": 24,
  "pill": 999
} as const;

export const typeScale = {
  "display": {
    "family": "display",
    "fontSize": 32,
    "lineHeight": 38,
    "fontWeight": 700
  },
  "title": {
    "family": "display",
    "fontSize": 22,
    "lineHeight": 28,
    "fontWeight": 600
  },
  "price": {
    "family": "display",
    "fontSize": 18,
    "lineHeight": 24,
    "fontWeight": 600
  },
  "heading": {
    "family": "sans",
    "fontSize": 17,
    "lineHeight": 24,
    "fontWeight": 600
  },
  "body": {
    "family": "sans",
    "fontSize": 15,
    "lineHeight": 22,
    "fontWeight": 400
  },
  "label": {
    "family": "sans",
    "fontSize": 13,
    "lineHeight": 18,
    "fontWeight": 600
  },
  "caption": {
    "family": "sans",
    "fontSize": 12,
    "lineHeight": 16,
    "fontWeight": 500
  }
} as const;

export type TypeStyleName = keyof typeof typeScale;
