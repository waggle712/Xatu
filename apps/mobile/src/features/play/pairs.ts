import type { FeedItem } from '@xatu/shared';

export type Pair = readonly [FeedItem, FeedItem];
export const ROUNDS = 6;
/** With fewer there is nothing to choose between. */
export const MIN_ROUNDS = 3;

/** Mixed, the same way for the same seed. */
function shuffle<T>(list: readonly T[], seed: number): T[] {
  const out = [...list];
  let s = (seed % 2147483646) + 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** What is really on sale nearby, two by two and from two makers where there are two. */
export function makePairs(items: readonly FeedItem[], seed: number): Pair[] {
  const left = shuffle(
    items.filter((i) => i.photo && (i.inStock || i.madeToOrder)),
    seed,
  );
  const pairs: Pair[] = [];
  while (pairs.length < ROUNDS && left.length >= 2) {
    const one = left.shift()!;
    const other = left.findIndex((i) => i.maker.handle !== one.maker.handle);
    pairs.push([one, left.splice(Math.max(0, other), 1)[0]!]);
  }
  return pairs.length >= MIN_ROUNDS ? pairs : [];
}

/** The maker chosen most often, if it was more than once. */
export function favouriteMaker(picks: readonly FeedItem[]): FeedItem['maker'] | null {
  const counts = new Map<string, number>();
  for (const p of picks) counts.set(p.maker.handle, (counts.get(p.maker.handle) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] > 1 ? picks.find((p) => p.maker.handle === top[0])!.maker : null;
}
