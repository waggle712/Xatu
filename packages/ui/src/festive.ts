/**
 * Colours for festival moments only: the garland on Home and the festival cards. They stand for
 * things people know (marigold, kumkum, brass, clay, mango leaf), and the brand colours stay as
 * they are. `ground*` is what cream words stand on: each has a contrast of 7 or more.
 */
export const festive = {
  cream: '#FFF3DC',
  white: '#FFFFFF',
  marigold: '#F09A1A',
  marigoldDeep: '#D9740F',
  turmeric: '#F7C64B',
  kumkum: '#C22F2A',
  kumkumDeep: '#8F1D22',
  rose: '#E07A8F',
  lotus: '#F3B3BE',
  leaf: '#4E8B3A',
  leafDeep: '#2C5F2D',
  leafLight: '#86B04E',
  clay: '#BF5E34',
  clayDeep: '#8D3F22',
  clayLight: '#DB8455',
  brass: '#D9A441',
  brassDeep: '#A87524',
  brassLight: '#F3D488',
  flame: '#FFD873',
  sky: '#8CC3DB',
  river: '#2F7F94',
  peacock: '#12808F',
  indigo: '#3A479C',
  violet: '#7C4D9E',
  saffron: '#F08A24',
  flagGreen: '#2E8B45',
  groundEarth: '#5E2413',
  groundMaroon: '#5C1327',
  groundNight: '#17204A',
  groundTeal: '#0A454D',
  groundForest: '#0A3323',
  groundPlum: '#40194D',
  groundOchre: '#5C3D08',
} as const;

export type FestiveInk = keyof typeof festive;
