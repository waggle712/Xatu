/**
 * The kolam of the day: a figure to draw in one go, over every line once. Each figure is put
 * together from rounds that give every dot an even number of lines, so it can always be finished,
 * from any dot (kolam.test.ts checks every one).
 */
export interface KolamLine {
  a: number;
  b: number;
  d: string;
}
export interface Kolam {
  dots: readonly (readonly [number, number])[];
  lines: readonly KolamLine[];
  /** Petals between a pair of lines, filled with one of three colours when the kolam is done. */
  petals: readonly { d: string; colour: 0 | 1 | 2 }[];
}

/** The drawing area is a square of this size. */
export const KOLAM_SIZE = 320;
const CENTRE = KOLAM_SIZE / 2;
const INNER = 76;
const OUTER = 136;

type Round = 'petals' | 'ring' | 'star' | 'leaves' | 'points' | 'rim';
type Recipe = readonly [count: number, ...rounds: Round[]];

/** Three weeks, easy on Monday and richer towards Sunday. */
const RECIPES: readonly Recipe[] = [
  [4, 'petals', 'ring'],
  [5, 'petals', 'star'],
  [4, 'petals', 'points'],
  [6, 'petals', 'ring'],
  [5, 'petals', 'points'],
  [6, 'petals', 'points'],
  [8, 'petals', 'ring', 'star'],
  [5, 'petals', 'ring'],
  [4, 'petals', 'leaves'],
  [6, 'ring', 'star', 'points'],
  [5, 'star', 'leaves'],
  [4, 'petals', 'leaves', 'rim'],
  [6, 'petals', 'leaves'],
  [5, 'petals', 'star', 'points', 'rim'],
  [6, 'petals', 'star'],
  [4, 'ring', 'points', 'rim'],
  [5, 'petals', 'leaves'],
  [8, 'petals', 'ring'],
  [6, 'petals', 'ring', 'points'],
  [5, 'petals', 'leaves', 'rim'],
  [8, 'petals', 'points'],
];
export const KOLAMS = RECIPES.length;

const n = (v: number) => Math.round(v * 10) / 10;
type Dot = readonly [number, number];
const around = (r: number, deg: number): Dot => [
  n(CENTRE + Math.cos((deg * Math.PI) / 180) * r),
  n(CENTRE + Math.sin((deg * Math.PI) / 180) * r),
];
/** From p to q, bent sideways by `bend` of its length. */
const bow = (p: Dot, q: Dot, bend: number) => {
  const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as const;
  const c = [n(mid[0] - (q[1] - p[1]) * bend), n(mid[1] + (q[0] - p[0]) * bend)];
  return {
    to: `Q${c.join(' ')} ${q.join(' ')}`,
    d: `M${p.join(' ')}Q${c.join(' ')} ${q.join(' ')}`,
  };
};

export function buildKolam([count, ...rounds]: Recipe): Kolam {
  const has = (r: Round) => rounds.includes(r);
  const step = 360 / count;
  const dots: Dot[] = [];
  const add = (dot: Dot) => dots.push(dot) - 1;
  const centre = has('petals') ? add([CENTRE, CENTRE]) : -1;
  const inner = Array.from({ length: count }, (_, i) => add(around(INNER, -90 + step * i)));
  // Between the inner dots for points, straight outside them for leaves.
  const shift = has('points') ? step / 2 : 0;
  const outer =
    has('points') || has('leaves') || has('rim')
      ? Array.from({ length: count }, (_, i) => add(around(OUTER, -90 + shift + step * i)))
      : [];
  const lines: KolamLine[] = [];
  const petals: { d: string; colour: 0 | 1 | 2 }[] = [];
  const join = (a: number, b: number, bend = 0) =>
    lines.push({ a, b, d: bow(dots[a]!, dots[b]!, bend).d });
  const pair = (a: number, b: number, bend: number, colour: 0 | 1 | 2) => {
    join(a, b, bend);
    join(a, b, -bend);
    const there = bow(dots[a]!, dots[b]!, bend).d;
    petals.push({ d: `${there}${bow(dots[b]!, dots[a]!, bend).to}Z`, colour });
  };
  const next = (i: number, by = 1) => (i + by) % count;
  for (let i = 0; i < count; i++) {
    if (has('petals'))
      pair(centre, inner[i]!, count > 6 ? 0.2 : 0.3, count % 2 ? 0 : i % 2 ? 1 : 0);
    if (has('ring')) join(inner[i]!, inner[next(i)]!, -0.16);
    if (has('star')) join(inner[i]!, inner[next(i, count === 8 ? 3 : 2)]!);
    if (has('leaves')) pair(inner[i]!, outer[i]!, 0.34, 2);
    if (has('points')) {
      join(inner[i]!, outer[i]!, 0.14);
      join(outer[i]!, inner[next(i)]!, 0.14);
    }
    if (has('rim')) join(outer[i]!, outer[next(i)]!, -0.14);
  }
  return { dots, lines, petals };
}

/** Everyone gets the same figure on the same day (a day in India). */
export const kolamOf = (day: string): Kolam => {
  // 4 January 2027 is a Monday.
  const days = Math.round((Date.parse(day) - Date.parse('2027-01-04')) / 86_400_000);
  return buildKolam(RECIPES[((days % KOLAMS) + KOLAMS) % KOLAMS]!);
};
export const kolamAt = (i: number): Kolam => buildKolam(RECIPES[i]!);

// ───────────────────────────── Drawing it ─────────────────────────────

/** What is drawn so far: where it began, and the lines in order. */
export interface Drawing {
  start: number | null;
  drawn: readonly number[];
}
export const EMPTY: Drawing = { start: null, drawn: [] };

/** The dot the line has reached. */
export function endOf(k: Kolam, { start, drawn }: Drawing): number | null {
  return drawn.reduce<number | null>((at, i) => {
    const line = k.lines[i]!;
    return line.a === at ? line.b : line.a;
  }, start);
}

const free = (k: Kolam, drawn: readonly number[], at: number) =>
  k.lines.flatMap((line, i) => (!drawn.includes(i) && (line.a === at || line.b === at) ? [i] : []));

/** The finger reached a dot: begins there, draws a line to it, or nothing happens. */
export function reach(k: Kolam, drawing: Drawing, dot: number): Drawing {
  if (drawing.start === null) return { start: dot, drawn: [] };
  const at = endOf(k, drawing)!;
  // Nothing drawn yet: another dot may still be the first one.
  const line = free(k, drawing.drawn, at).find((i) => {
    const { a, b } = k.lines[i]!;
    return (a === at ? b : a) === dot;
  });
  if (line === undefined) return drawing.drawn.length ? drawing : { start: dot, drawn: [] };
  return { start: drawing.start, drawn: [...drawing.drawn, line] };
}

export const undo = ({ start, drawn }: Drawing): Drawing =>
  drawn.length ? { start, drawn: drawn.slice(0, -1) } : EMPTY;

export const isDone = (k: Kolam, { drawn }: Drawing) => drawn.length === k.lines.length;

/** No line leads on from here, and some are still missing. */
export const isStuck = (k: Kolam, drawing: Drawing) =>
  drawing.start !== null &&
  !isDone(k, drawing) &&
  free(k, drawing.drawn, endOf(k, drawing)!).length === 0;

/** Can the rest still be drawn in one go from here? */
function open(k: Kolam, drawn: readonly number[], at: number): boolean {
  const rest = k.lines.filter((_, i) => !drawn.includes(i));
  if (rest.length === 0) return true;
  const seen = new Set([at]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { a, b } of rest) {
      if (seen.has(a) !== seen.has(b)) {
        seen.add(a).add(b);
        grew = true;
      }
    }
  }
  return rest.every((l) => seen.has(l.a));
}

/** The next dot on a way that can be finished, or null: first some lines must be undone. */
export function hint(k: Kolam, drawing: Drawing): number | null {
  if (drawing.start === null) return 0;
  const at = endOf(k, drawing)!;
  const line = free(k, drawing.drawn, at).find((i) => {
    const { a, b } = k.lines[i]!;
    return open(k, [...drawing.drawn, i], a === at ? b : a);
  });
  if (line === undefined) return null;
  const { a, b } = k.lines[line]!;
  return a === at ? b : a;
}
