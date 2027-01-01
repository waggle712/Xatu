import { dayNumber, dice } from './week';

/**
 * Pallanguzhi alone: fourteen cups, seven of them yours (0 to 6, the near side). You lift a cup,
 * drop its seeds one by one into the next cups, and go on with the cup after the last seed. If that
 * one is empty, the seeds in the cup behind it are yours and the turn ends.
 */
export const CUPS = 14;
export const TURNS = 3;

export interface Shells {
  cups: readonly number[];
  /** Seeds to win in three turns. */
  goal: number;
}
export interface Board {
  cups: readonly number[];
  won: number;
}
/** One thing that is seen on the board, in order: a cup lifted, a seed dropped, seeds won. */
export interface Step extends Board {
  cup: number;
  hand: number;
}

const MAX_STEPS = 160;

/** The turn from that cup, step by step. */
export function sow(board: Board, from: number): Step[] {
  const cups = [...board.cups];
  let won = board.won;
  let at = from;
  const steps: Step[] = [];
  const note = (cup: number, hand: number) => steps.push({ cups: [...cups], won, cup, hand });
  while (cups[at]! > 0 && steps.length < MAX_STEPS) {
    let hand = cups[at]!;
    cups[at] = 0;
    note(at, hand);
    while (hand > 0) {
      at = (at + 1) % CUPS;
      cups[at]!++;
      hand--;
      note(at, hand);
    }
    at = (at + 1) % CUPS;
  }
  if (cups[at] === 0) {
    const prize = (at + 1) % CUPS;
    won += cups[prize]!;
    cups[prize] = 0;
    note(prize, 0);
  }
  return steps;
}

export const after = (board: Board, from: number): Board => {
  const last = sow(board, from).at(-1);
  return last ? { cups: last.cups, won: last.won } : board;
};

const mine = (b: Board) => [0, 1, 2, 3, 4, 5, 6].filter((i) => b.cups[i]! > 0);

/** The most that can be won from here in that many turns, and the cup to begin with. */
export function best(b: Board, turns: number): { won: number; cup: number | null } {
  let top = { won: b.won, cup: null as number | null };
  if (turns > 0)
    for (const cup of mine(b)) {
      const { won } = best(after(b, cup), turns - 1);
      if (won > top.won || top.cup === null) top = { won, cup };
    }
  return top;
}

/** What every way to play three turns wins, the most first. */
function outcomes(b: Board, turns: number): number[] {
  const cups = turns ? mine(b) : [];
  if (cups.length === 0) return [b.won];
  return cups.flatMap((cup) => outcomes(after(b, cup), turns - 1));
}

export function shellsOf(day: string): Shells {
  const roll = dice(dayNumber(day));
  for (;;) {
    const cups = Array.from({ length: CUPS }, () => 2 + roll(5));
    const ends = outcomes({ cups, won: 0 }, TURNS).sort((a, b) => b - a);
    // About one way in fifteen is good enough: to be found with a little looking ahead.
    const goal = ends[Math.floor(ends.length / 15)]!;
    if (goal >= 8 && goal > ends[Math.floor(ends.length / 3)]!) return { cups, goal };
  }
}
