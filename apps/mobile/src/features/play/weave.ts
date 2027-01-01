import { dayNumber, dice } from './week';

/**
 * Weave the motif: the numbers beside a row or above a column say how many gold threads lie next to
 * each other there, group by group. Only one motif fits them, and it is the same from both sides,
 * like the buttas on a saree.
 */
export const THREADS = 6;
/** Row by row; bit x is the thread in column x. */
export type Cloth = readonly number[];

const LINE = 2 ** THREADS;
const has = (row: number, x: number) => (row >> x) & 1;

export const groups = (line: number): number[] => {
  const out: number[] = [];
  for (let x = 0, run = 0; x <= THREADS; x++) {
    if (x < THREADS && has(line, x)) run++;
    else if (run) {
      out.push(run);
      run = 0;
    }
  }
  return out;
};
export const column = (cloth: Cloth, x: number) =>
  cloth.reduce((c, row, y) => c | (has(row, x) << y), 0);

const KEY = Array.from({ length: LINE }, (_, line) => groups(line).join());
/** All lines with the same numbers. */
const SAME = new Map<string, number[]>();
KEY.forEach((k, line) => SAME.set(k, [...(SAME.get(k) ?? []), line]));

/** How many cloths have exactly these numbers; stops counting at two. */
export function fits(cloth: Cloth): number {
  const rows = cloth.map((row) => SAME.get(KEY[row]!)!);
  const columns = cloth.map((_, x) => SAME.get(KEY[column(cloth, x)]!)!);
  let found = 0;
  const weave = (y: number, open: readonly number[][]) => {
    if (found > 1) return;
    if (y === THREADS) {
      found++;
      return;
    }
    for (const row of rows[y]!) {
      const next = open.map((lines, x) => lines.filter((l) => has(l, y) === has(row, x)));
      if (next.every((l) => l.length > 0)) weave(y + 1, next);
    }
  };
  weave(0, columns);
  return found;
}

export function weaveOf(day: string): Cloth {
  const roll = dice(dayNumber(day));
  for (;;) {
    const cloth = Array.from({ length: THREADS }, () => {
      const half = roll(8);
      // The right half is the left one in a mirror.
      return [0, 1, 2].reduce(
        (row, x) => (has(half, x) ? row | (1 << x) | (1 << (5 - x)) : row),
        0,
      );
    });
    const gold = cloth.reduce((n, row) => n + groups(row).reduce((a, b) => a + b, 0), 0);
    const full = cloth.every((row, y) => row > 0 && column(cloth, y) > 0);
    if (full && gold >= 16 && gold <= 24 && new Set(cloth).size >= 4 && fits(cloth) === 1)
      return cloth;
  }
}

export const same = (a: Cloth, b: Cloth) => a.every((row, y) => row === b[y]);
export const flip = (cloth: Cloth, x: number, y: number): Cloth =>
  cloth.map((row, i) => (i === y ? row ^ (1 << x) : row));
/** Are the numbers of that row or column met? */
export const met = (now: number, goal: number) => KEY[now] === KEY[goal];
