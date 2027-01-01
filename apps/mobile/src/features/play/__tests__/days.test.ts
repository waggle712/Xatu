import { colourOf, DYES, dyeOf, MEASURES, RECIPES, right } from '../dye';
import { fitting, garlandOf, holds } from '../garland';
import { allLit, lampsOf, touch, wayToLight } from '../lamps';
import { after, best, shellsOf, sow, TURNS } from '../shells';
import { column, fits, flip, groups, met, same, THREADS, weaveOf } from '../weave';
import { dayAfter, GAMES, gameOf, lastWeek } from '../week';
import { isWhole, nextRing, turn, ways, wheelOf } from '../wheel';

/** Two years of days, and some before the first one. */
const DAYS = Array.from({ length: 740 }, (_, i) =>
  new Date(Date.parse('2026-12-28') + i * 86_400_000).toISOString().slice(0, 10),
);
const daysOf = (game: string) => DAYS.filter((d) => gameOf(d) === game);

describe('the week', () => {
  it('has another game every day, and all seven within a week', () => {
    expect(gameOf('2027-01-04')).toBe('kolam');
    expect(gameOf('2027-01-10')).toBe('wheel');
    DAYS.forEach((d) => expect(gameOf(d)).not.toBe(gameOf(dayAfter(d))));
    expect(lastWeek('2027-01-02')).toEqual([
      '2027-01-02',
      '2027-01-01',
      '2026-12-31',
      '2026-12-30',
      '2026-12-29',
      '2026-12-28',
      '2026-12-27',
    ]);
    expect(new Set(lastWeek('2027-03-02').map(gameOf)).size).toBe(GAMES.length);
  });
  it.each([
    ['lamps', lampsOf],
    ['shells', shellsOf],
    ['dye', dyeOf],
    ['garland', garlandOf],
    ['weave', weaveOf],
    ['wheel', wheelOf],
  ] as const)(
    '%s is the same for everybody, and not one of the four weeks before',
    (game, make) => {
      const made = daysOf(game)
        .slice(0, 24)
        .map((d) => JSON.stringify(make(d)));
      expect(made).toEqual(
        daysOf(game)
          .slice(0, 24)
          .map((d) => JSON.stringify(make(d))),
      );
      made.forEach((m, i) => expect(made.slice(Math.max(0, i - 4), i)).not.toContain(m));
    },
  );
});

it('lamps: every day can be lit, in three touches or more', () => {
  for (const day of daysOf('lamps')) {
    const l = lampsOf(day);
    const way = wayToLight(l, l.start)!;
    expect(way.length).toBeGreaterThanOrEqual(3);
    expect(allLit(l, l.start)).toBe(false);
    expect(
      allLit(
        l,
        way.reduce((lit, lamp) => touch(l, lit, lamp), l.start),
      ),
    ).toBe(true);
  }
});

describe('shells', () => {
  it('drops them one by one, goes on, and wins what lies behind an empty cup', () => {
    const cups = [2, 1, 1, 0, 5, ...Array<number>(9).fill(0)];
    // Two from cup 0 into 1 and 2; cup 3 is empty, so the five in cup 4 are won.
    expect(after({ cups, won: 0 }, 0)).toEqual({
      cups: [0, 2, 2, ...Array<number>(11).fill(0)],
      won: 5,
    });
    expect(sow({ cups, won: 0 }, 0).map((s) => [s.cup, s.hand])).toEqual([
      [0, 2],
      [1, 1],
      [2, 0],
      [4, 0],
    ]);
  });
  it('no seed is ever lost, and every goal can be reached', () => {
    for (const day of daysOf('shells').slice(0, 40)) {
      const { cups, goal } = shellsOf(day);
      const total = cups.reduce((a, b) => a + b, 0);
      let b = { cups, won: 0 } as ReturnType<typeof after>;
      for (let left = TURNS; left > 0; left--) {
        b = after(b, best(b, left).cup!);
        expect(b.cups.reduce((x, y) => x + y, 0) + b.won).toBe(total);
      }
      expect(b.won).toBeGreaterThanOrEqual(goal);
    }
  });
});

describe('dye', () => {
  it('five right measures are the cloth, and only those', () => {
    for (const day of daysOf('dye')) {
      const cloth = dyeOf(day);
      expect(cloth.reduce((a, b) => a + b, 0)).toBe(MEASURES);
      expect(RECIPES.filter((r) => right(r, cloth) === MEASURES)).toEqual([cloth]);
    }
  });
  it('each dye has its own colour', () => {
    const pure = DYES.map((_, i) => colourOf(DYES.map((__, j) => (i === j ? 1 : 0))));
    expect(new Set(pure.map(String)).size).toBe(4);
    expect(colourOf([0, 0, 0, 0])).toEqual([255, 255, 255]);
  });
});

it('garland: one order only makes every sentence true, and none is said for nothing', () => {
  for (const day of daysOf('garland').slice(0, 52)) {
    const { clues, answer, start } = garlandOf(day);
    expect(fitting(clues)).toEqual([answer]);
    expect(clues.length).toBeGreaterThanOrEqual(3);
    expect(clues.length).toBeLessThanOrEqual(5);
    clues.forEach((c) => expect(fitting(clues.filter((x) => x !== c)).length).toBeGreaterThan(1));
    expect(clues.every((c) => holds(c, start))).toBe(false);
  }
});

it('weave: the numbers fit one motif only', () => {
  expect(groups(0b110111)).toEqual([3, 2]);
  for (const day of daysOf('weave')) {
    const cloth = weaveOf(day);
    expect(fits(cloth)).toBe(1);
    let mine = Array<number>(THREADS).fill(0) as readonly number[];
    cloth.forEach((row, y) => {
      for (let x = 0; x < THREADS; x++) if ((row >> x) & 1) mine = flip(mine, x, y);
    });
    expect(same(mine, cloth)).toBe(true);
    cloth.forEach((_, x) => expect(met(column(mine, x), column(cloth, x))).toBe(true));
  }
});

it('wheel: every position leads back to the whole picture', () => {
  for (const day of daysOf('wheel')) {
    const w = wheelOf(day);
    expect(ways(w.moves).size).toBe(512);
    let at = w.start;
    let touches = 0;
    for (let ring = nextRing(w, at); ring !== null; ring = nextRing(w, at)) {
      at = turn(at, w.moves[ring]!);
      touches++;
    }
    expect(isWhole(at)).toBe(true);
    expect(touches).toBeGreaterThanOrEqual(5);
    expect(touches).toBeLessThanOrEqual(8);
  }
});
