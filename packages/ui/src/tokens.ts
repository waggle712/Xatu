// GENERATED from docs/brand-kit/tokens.json by scripts/build-tokens.mjs. Do not edit by hand.

export const lightColors = {
  "surface": "#F6E9DA",
  "surfaceRaised": "#FFFFFF",
  "surfaceWarm": "#EEDCC7",
  "ink": "#0A3323",
  "inkMuted": "#50635A",
  "line": "#E3D2BE",
  "taupe": "#B3A591",
  "brand": "#0A3323",
  "brandFill": "#839958",
  "onBrand": "#FFFFFF",
  "blush": "#E7ECD8",
  "plum": "#0A3323",
  "onPlum": "#F6E9DA",
  "marigold": "#0A3323",
  "onMarigold": "#FFFFFF",
  "sage": "#4C6426",
  "sageSoft": "#E7ECD8",
  "gold": "#B9812A",
  "goldText": "#77500F",
  "critical": "#A2352A",
  "focusRing": "#105666",
  "coral": "#D3968C",
  "coralSoft": "#F4DFDA",
  "onCoral": "#0A3323",
  "olive": "#839958",
  "midnight": "#105666",
  "midnightSoft": "#DDE8E8",
  "onMidnight": "#FFFFFF",
  "onPhoto": "#FFFFFF",
  "scrim": "rgba(6,28,19,0.58)",
  "photoBlack": "#07140E"
} as const;

export const darkColors = {
  "surface": "#0A1F16",
  "surfaceRaised": "#11291E",
  "surfaceWarm": "#1A3528",
  "ink": "#F6E9DA",
  "inkMuted": "#B4C1B3",
  "line": "#274435",
  "taupe": "#61766A",
  "brand": "#C6D5A3",
  "brandFill": "#839958",
  "onBrand": "#0A1F16",
  "blush": "#23402F",
  "plum": "#153A29",
  "onPlum": "#F6E9DA",
  "marigold": "#C6D5A3",
  "onMarigold": "#0A3323",
  "sage": "#AFC581",
  "sageSoft": "#1E3B2C",
  "gold": "#E3B45C",
  "goldText": "#E3B45C",
  "critical": "#FF9F92",
  "focusRing": "#8FC7D3",
  "coral": "#D3968C",
  "coralSoft": "#3C2A27",
  "onCoral": "#0A1F16",
  "olive": "#839958",
  "midnight": "#8FC7D3",
  "midnightSoft": "#12353D",
  "onMidnight": "#06222A",
  "onPhoto": "#FFFFFF",
  "scrim": "rgba(3,14,9,0.66)",
  "photoBlack": "#07140E"
} as const;

export type ColorToken = keyof typeof lightColors;
export type Colors = Record<ColorToken, string>;

/** 4-based spacing scale. space[4] = 16 is the screen margin. */
export const space = {
  "1": 4,
  "2": 8,
  "3": 12,
  "4": 16,
  "5": 20,
  "6": 24,
  "8": 32
} as const;

export const radius = {
  "sm": 8,
  "md": 12,
  "lg": 16,
  "xl": 24,
  "pill": 999
} as const;

export const typeScale = {
  "hero": {
    "family": "sans",
    "fontSize": 34,
    "lineHeight": 38,
    "fontWeight": 800,
    "letterSpacing": -0.8
  },
  "display": {
    "family": "sans",
    "fontSize": 28,
    "lineHeight": 34,
    "fontWeight": 800,
    "letterSpacing": -0.6
  },
  "title": {
    "family": "sans",
    "fontSize": 20,
    "lineHeight": 26,
    "fontWeight": 700,
    "letterSpacing": -0.3
  },
  "heading": {
    "family": "sans",
    "fontSize": 16,
    "lineHeight": 22,
    "fontWeight": 700,
    "letterSpacing": -0.1
  },
  "body": {
    "family": "sans",
    "fontSize": 15,
    "lineHeight": 22,
    "fontWeight": 400,
    "letterSpacing": 0
  },
  "label": {
    "family": "sans",
    "fontSize": 14,
    "lineHeight": 20,
    "fontWeight": 600,
    "letterSpacing": 0
  },
  "caption": {
    "family": "sans",
    "fontSize": 12,
    "lineHeight": 16,
    "fontWeight": 500,
    "letterSpacing": 0
  },
  "price": {
    "family": "sans",
    "fontSize": 17,
    "lineHeight": 22,
    "fontWeight": 800,
    "letterSpacing": -0.2
  },
  "button": {
    "family": "sans",
    "fontSize": 16,
    "lineHeight": 22,
    "fontWeight": 700,
    "letterSpacing": 0
  },
  "nav": {
    "family": "sans",
    "fontSize": 12,
    "lineHeight": 16,
    "fontWeight": 600,
    "letterSpacing": 0
  }
} as const;

export type TypeStyleName = keyof typeof typeScale;
