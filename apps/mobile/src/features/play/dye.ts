import { dayNumber, dice } from './week';

/**
 * Match the cloth: five measures from four plant dyes give its colour. Every dip shows the colour
 * you get and how many of the five measures were right, so it can be worked out without seeing the
 * colours at all.
 */
export const DYES = ['turmeric', 'madder', 'indigo', 'bark'] as const;
export type Dye = (typeof DYES)[number];
export const MEASURES = 5;

/** What undyed cotton in a full vat of each dye gives back of red, green and blue light. */
const VAT: Record<Dye, readonly [number, number, number]> = {
  turmeric: [0.95, 0.7, 0.1],
  madder: [0.78, 0.13, 0.13],
  indigo: [0.1, 0.19, 0.5],
  bark: [0.33, 0.24, 0.18],
};

/** How many measures of each dye, in the order of DYES. */
export type Recipe = readonly number[];

/** Dyes take light away, so they multiply; the colour as red, green and blue from 0 to 255. */
export function colourOf(recipe: Recipe): readonly [number, number, number] {
  const total = recipe.reduce((a, b) => a + b, 0) || 1;
  const light = [0, 1, 2].map((c) =>
    DYES.reduce((v, dye, i) => v * VAT[dye][c]! ** (recipe[i]! / total), 1),
  );
  return light.map((v) => Math.round(255 * v ** 0.8)) as unknown as readonly [
    number,
    number,
    number,
  ];
}

export const right = (a: Recipe, b: Recipe) => a.reduce((sum, n, i) => sum + Math.min(n, b[i]!), 0);

export const RECIPES: readonly Recipe[] = Array.from({ length: 6 ** 4 }, (_, i) => [
  i % 6,
  Math.floor(i / 6) % 6,
  Math.floor(i / 36) % 6,
  Math.floor(i / 216),
]).filter((r) => r.reduce((a, b) => a + b, 0) === MEASURES);

/** Three dyes at least are in it, and it is not the cloth of the week before. */
const GOOD = RECIPES.filter((r) => r.filter(Boolean).length >= 3);

export function dyeOf(day: string): Recipe {
  const week = Math.floor(dayNumber(day) / 7);
  // A walk through all of them in leaps, so each comes once before one comes again.
  const at = (week * 11 + dice(1)(GOOD.length)) % GOOD.length;
  return GOOD[(at + GOOD.length) % GOOD.length]!;
}
