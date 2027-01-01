import { dayNumber, dice, shuffled } from './week';

/** String the garland: six flowers, and a few sentences that only one order makes all true. */
export const FLOWERS = ['marigold', 'yellow', 'rose', 'mum', 'jasmine', 'leaf'] as const;
export type Flower = (typeof FLOWERS)[number];
/** From left to right. */
export type Order = readonly Flower[];

export type Clue =
  | { kind: 'next' | 'apart' | 'left' | 'between'; a: Flower; b: Flower }
  | { kind: 'end' | 'inside'; a: Flower };

export function holds(clue: Clue, order: Order): boolean {
  const a = order.indexOf(clue.a);
  if (!('b' in clue)) {
    const atEnd = a === 0 || a === order.length - 1;
    return clue.kind === 'end' ? atEnd : !atEnd;
  }
  const b = order.indexOf(clue.b);
  const gap = Math.abs(a - b);
  if (clue.kind === 'next') return gap === 1;
  if (clue.kind === 'apart') return gap !== 1;
  if (clue.kind === 'between') return gap === 2;
  return a < b;
}

const orders = (rest: readonly Flower[]): Order[] =>
  rest.length === 0
    ? [[]]
    : rest.flatMap((f) => orders(rest.filter((x) => x !== f)).map((o) => [f, ...o]));
let every: Order[] | null = null;
/** All 720 ways to string six flowers. */
export const allOrders = () => (every ??= orders(FLOWERS));

export const fitting = (clues: readonly Clue[]) =>
  allOrders().filter((o) => clues.every((c) => holds(c, o)));

export interface Garland {
  clues: readonly Clue[];
  answer: Order;
  /** How the flowers lie there at first; no sentence-by-sentence gift. */
  start: Order;
}

const MOST_CLUES = 5;

export function garlandOf(day: string): Garland {
  const roll = dice(dayNumber(day));
  for (;;) {
    const answer = shuffled(FLOWERS, roll);
    const pairs = FLOWERS.flatMap((a, i) => FLOWERS.slice(i + 1).map((b) => [a, b] as const));
    const said: Clue[] = [
      ...pairs.flatMap(([a, b]): Clue[] => [
        { kind: 'next', a, b },
        { kind: 'apart', a, b },
        { kind: 'between', a, b },
        { kind: 'left', a, b },
        { kind: 'left', a: b, b: a },
      ]),
      ...FLOWERS.flatMap((a): Clue[] => [
        { kind: 'end', a },
        { kind: 'inside', a },
      ]),
    ].filter((c) => holds(c, answer));
    let clues: Clue[] = [];
    let left = allOrders();
    // Each sentence must rule something out, and the same kind is not said three times.
    for (const clue of shuffled(said, roll)) {
      if (clues.filter((c) => c.kind === clue.kind).length >= 2) continue;
      const fewer = left.filter((o) => holds(clue, o));
      if (fewer.length > left.length * 0.62) continue;
      clues.push(clue);
      left = fewer;
      if (left.length === 1) break;
    }
    if (left.length !== 1) continue;
    for (const c of clues) {
      const rest = clues.filter((x) => x !== c);
      if (fitting(rest).length === 1) clues = rest;
    }
    if (clues.length > MOST_CLUES) continue;
    const start = shuffled(FLOWERS, roll);
    if (clues.filter((c) => holds(c, start)).length <= 1) return { clues, answer, start };
  }
}

export const swap = (order: Order, i: number, j: number): Order =>
  order.map((f, k) => (k === i ? order[j]! : k === j ? order[i]! : f));
