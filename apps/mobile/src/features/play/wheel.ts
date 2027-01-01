import { dayNumber, dice } from './week';

/**
 * The potter's wheel: a photo of something made nearby, cut into three rings that have been turned.
 * A ring takes others along when it turns, so the last one put right can spoil the first.
 */
export const RINGS = 3;
/** Eighths of a turn. */
export const NOTCHES = 8;
/** How far each ring is turned, the outer one first; all zero is the whole picture. */
export type Turned = readonly number[];

export interface Wheel {
  start: Turned;
  /** What a touch on ring i does to every ring. */
  moves: readonly Turned[];
}

/** Each can reach every position (wheel.test.ts). */
const GEARS: readonly (readonly Turned[])[] = [
  [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 1],
  ],
  [
    [1, 0, 1],
    [0, 1, 0],
    [0, 1, 1],
  ],
  [
    [1, 7, 0],
    [0, 1, 0],
    [1, 0, 1],
  ],
  [
    [1, 0, 0],
    [1, 1, 0],
    [0, 7, 1],
  ],
  [
    [1, 1, 1],
    [0, 1, 7],
    [0, 0, 1],
  ],
];

export const turn = (at: Turned, move: Turned): Turned =>
  at.map((n, i) => (n + move[i]!) % NOTCHES);
export const isWhole = (at: Turned) => at.every((n) => n === 0);

const key = (at: Turned) => at[0]! * 64 + at[1]! * 8 + at[2]!;

/** Touches from every position to the whole picture, and the ring to begin with. */
export function ways(moves: readonly Turned[]): Map<number, { left: number; ring: number }> {
  const back = moves.map((m) => m.map((n) => (NOTCHES - n) % NOTCHES));
  const found = new Map([[0, { left: 0, ring: -1 }]]);
  let edge: Turned[] = [[0, 0, 0]];
  for (let left = 1; edge.length > 0; left++) {
    const next: Turned[] = [];
    for (const at of edge)
      back.forEach((m, ring) => {
        const from = turn(at, m);
        if (found.has(key(from))) return;
        found.set(key(from), { left, ring });
        next.push(from);
      });
    edge = next;
  }
  return found;
}
/** The next ring to touch on the shortest way, or null when the picture is whole. */
export const nextRing = (w: Wheel, at: Turned): number | null => {
  const way = ways(w.moves).get(key(at));
  return way && way.left > 0 ? way.ring : null;
};

export function wheelOf(day: string): Wheel {
  const week = Math.floor(dayNumber(day) / 7);
  const roll = dice(dayNumber(day));
  const moves = GEARS[((week % GEARS.length) + GEARS.length) % GEARS.length]!;
  const found = ways(moves);
  for (;;) {
    const start = [roll(NOTCHES), roll(NOTCHES), roll(NOTCHES)];
    const left = found.get(key(start))?.left ?? 0;
    if (start.every((n) => n > 0) && left >= 5 && left <= 8) return { start, moves };
  }
}
