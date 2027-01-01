import { dayNumber, dice } from './week';

/**
 * Light every lamp. The lamps stand on a kolam: touching one turns it and every lamp that a white
 * line joins to it, so a lit one goes out and a dark one lights up.
 */
export interface Lamps {
  /** Where they stand, in a square of 100. */
  at: readonly (readonly [number, number])[];
  lines: readonly (readonly [number, number])[];
  /** Lit at the start: bit i is lamp i. */
  start: number;
}

const ring = (n: number, r: number, turn = -90) =>
  Array.from({ length: n }, (_, i) => {
    const a = ((turn + (360 / n) * i) * Math.PI) / 180;
    return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r] as const;
  });
const round = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => [from + i, from + ((i + 1) % n)] as const);
const spokes = (n: number, centre: number, by = 1) =>
  Array.from({ length: Math.ceil(n / by) }, (_, i) => [i * by, centre] as const);

/** Figures to stand on, from six lamps to nine. */
const FIGURES: readonly Omit<Lamps, 'start'>[] = [
  { at: [...ring(6, 38), [50, 50]], lines: [...round(6), ...spokes(6, 6, 2)] },
  { at: [...ring(5, 39), [50, 50]], lines: [...round(5), ...spokes(5, 5)] },
  { at: [...ring(8, 39), [50, 50]], lines: [...round(8), ...spokes(8, 8, 2)] },
  {
    at: [...ring(4, 40), ...ring(4, 19, -45)],
    lines: [
      ...round(4, 4),
      ...[0, 1, 2, 3].flatMap((i) => [[i, 4 + i] as const, [i, 4 + ((i + 3) % 4)] as const]),
    ],
  },
  {
    at: [0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => [14 + x * 36, 14 + y * 36] as const)),
    lines: [
      [0, 1],
      [1, 2],
      [3, 4],
      [4, 5],
      [6, 7],
      [7, 8],
      [0, 3],
      [3, 6],
      [1, 4],
      [4, 7],
      [2, 5],
      [5, 8],
    ],
  },
  { at: [...ring(7, 39), [50, 50]], lines: [...round(7), [0, 7], [2, 7], [5, 7]] },
];

const all = (l: Pick<Lamps, 'at'>) => 2 ** l.at.length - 1;

/** What a touch turns: the lamp and the lamps on its lines. */
export const turns = (l: Pick<Lamps, 'lines'>, lamp: number): number =>
  l.lines.reduce(
    (m, [a, b]) => (a === lamp ? m | (1 << b) : b === lamp ? m | (1 << a) : m),
    1 << lamp,
  );

export const touch = (l: Lamps, lit: number, lamp: number) => lit ^ turns(l, lamp);
export const allLit = (l: Lamps, lit: number) => lit === all(l);

/** The shortest way to light them all: which lamps to touch, in any order. Null if there is none. */
export function wayToLight(l: Omit<Lamps, 'start'>, lit: number): number[] | null {
  const n = l.at.length;
  const effect = l.at.map((_, i) => turns(l, i));
  let best: number[] | null = null;
  for (let set = 0; set < 1 << n; set++) {
    let end = lit;
    const touched: number[] = [];
    for (let i = 0; i < n; i++)
      if (set & (1 << i)) {
        end ^= effect[i]!;
        touched.push(i);
      }
    if (end === all(l) && (!best || touched.length < best.length)) best = touched;
  }
  return best;
}

export function lampsOf(day: string): Lamps {
  const week = Math.floor(dayNumber(day) / 7);
  const roll = dice(dayNumber(day));
  const figure = FIGURES[((week % FIGURES.length) + FIGURES.length) % FIGURES.length]!;
  // Three touches at least, or it is over before it began.
  for (;;) {
    let start = all(figure);
    for (let i = 0; i < figure.at.length; i++) if (roll(2)) start ^= turns(figure, i);
    if ((wayToLight(figure, start)?.length ?? 0) >= 3) return { ...figure, start };
  }
}
