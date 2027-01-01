/**
 * The game of the day: seven different games, one for each weekday, and every one is made anew for
 * its date. All of them come from things that are made or played here.
 */
export const GAMES = ['kolam', 'lamps', 'shells', 'dye', 'garland', 'weave', 'wheel'] as const;
export type Game = (typeof GAMES)[number];

/** Whole days since Monday, 4 January 2027. */
export const dayNumber = (day: string): number =>
  Math.round((Date.parse(day) - Date.parse('2027-01-04')) / 86_400_000);

const mod = (n: number, by: number) => ((n % by) + by) % by;

/** Kolam on Monday, and so on to the potter's wheel on Sunday. */
export const gameOf = (day: string): Game => GAMES[mod(dayNumber(day), 7)]!;

/** Today and the six days before it, the newest first: what was missed can still be played. */
export const lastWeek = (today: string): string[] =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(Date.parse(today) - i * 86_400_000).toISOString().slice(0, 10),
  );

/** The day after: its game is named when today's is done. */
export const dayAfter = (day: string): string =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

/** Numbers that look random and are the same for everybody on that day (mulberry32). */
export function dice(seed: number): (below: number) => number {
  let a = Math.imul(seed + 1000, 2_654_435_761) >>> 0;
  return (below) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4_294_967_296) * below);
  };
}

export function shuffled<T>(list: readonly T[], roll: (below: number) => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = roll(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
