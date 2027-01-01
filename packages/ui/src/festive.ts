/**
 * Colours for festivals and small games only. The pictures there are real photos; these are the inks
 * beside them: words on a photo, the thread of a garland, rice flour, dye, the ground under a photo.
 * The brand colours stay as they are. `ground*` is what cream words stand on: each has a contrast of
 * 7 or more.
 */
export const festive = {
  cream: '#FFF3DC',
  marigold: '#F09A1A',
  turmeric: '#F7C64B',
  kumkumDeep: '#8F1D22',
  rose: '#E07A8F',
  leaf: '#4E8B3A',
  leafLight: '#86B04E',
  brassDeep: '#A87524',
  flame: '#FFD873',
  groundEarth: '#5E2413',
  groundMaroon: '#5C1327',
  groundNight: '#17204A',
  groundTeal: '#0A454D',
  groundForest: '#0A3323',
  groundPlum: '#40194D',
  groundOchre: '#5C3D08',
} as const;

export type FestiveInk = keyof typeof festive;
