import type { FestiveInk } from '@xatu/ui';

/**
 * The festival drawings, as flat shapes in the festive colours. No text, no faces and no gods: the
 * things a house puts out on the day (a pot, lamps, a garland, a plate of sweets). The national
 * days use the three colours as ribbon only, never the flag or the chakra.
 */
export interface Shape {
  d: string;
  fill?: FestiveInk;
  stroke?: FestiveInk;
  width?: number;
  opacity?: number;
}

export type Scene =
  | 'sparkle'
  | 'pot'
  | 'feathers'
  | 'ribbons'
  | 'lotus'
  | 'lamp'
  | 'lantern'
  | 'colours'
  | 'eggs'
  | 'kalasam'
  | 'fruits'
  | 'chariot'
  | 'river'
  | 'rakhi'
  | 'kolukattai'
  | 'pookalam'
  | 'golu'
  | 'diyas'
  | 'tree';

export type Garland =
  'mango' | 'marigold' | 'lamps' | 'lanterns' | 'bunting' | 'stars' | 'petals' | 'tassels';

/** Every scene is drawn in this box; it stands on its lower edge. */
export const SCENE = { width: 160, height: 140 } as const;
/** One repeat of a garland. */
export const GARLAND = { width: 120, height: 40 } as const;

// ───────────────────────────── Strokes of the brush ─────────────────────────────

const n = (v: number) => Math.round(v * 10) / 10;
const turn = (deg: number) => (deg * Math.PI) / 180;
const at = (cx: number, cy: number, r: number, deg: number): [number, number] => [
  n(cx + Math.cos(turn(deg)) * r),
  n(cy + Math.sin(turn(deg)) * r),
];
const fill = (d: string, ink: FestiveInk, opacity?: number): Shape => ({
  d,
  fill: ink,
  ...(opacity !== undefined && { opacity }),
});
const line = (d: string, ink: FestiveInk, width: number, opacity?: number): Shape => ({
  d,
  stroke: ink,
  width,
  ...(opacity !== undefined && { opacity }),
});
const oval = (cx: number, cy: number, rx: number, ry = rx) =>
  `M${n(cx - rx)} ${n(cy)}a${n(rx)} ${n(ry)} 0 1 0 ${n(rx * 2)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-rx * 2)} 0Z`;

/** A petal or a leaf from (x, y) in a direction: `belly` is where it is widest, 0 to 1. */
function petal(x: number, y: number, deg: number, length: number, half: number, belly = 0.5) {
  const [tx, ty] = at(x, y, length, deg);
  const mid = at(x, y, length * belly, deg);
  const side = (s: number, along: number, out: number) => {
    const p = at(mid[0], mid[1], length * along, deg);
    return at(p[0], p[1], half * out * s, deg + 90).join(' ');
  };
  return (
    `M${n(x)} ${n(y)}C${side(1, -belly * 0.55, 0.9)} ${side(1, 0, 1.32)} ${side(1, 0.16, 0.95)}` +
    `C${side(1, 0.3, 0.6)} ${side(1, (1 - belly) * 0.8, 0.16)} ${tx} ${ty}` +
    `C${side(-1, (1 - belly) * 0.8, 0.16)} ${side(-1, 0.3, 0.6)} ${side(-1, 0.16, 0.95)}` +
    `C${side(-1, 0, 1.32)} ${side(-1, -belly * 0.55, 0.9)} ${n(x)} ${n(y)}Z`
  );
}
const wheel = (count: number, draw: (deg: number, i: number) => string, from = -90) =>
  Array.from({ length: count }, (_, i) => draw(from + (360 / count) * i, i)).join('');

/** A scalloped disc: the edge of a marigold. */
function frill(cx: number, cy: number, r: number, bumps: number, from = 0) {
  const step = 360 / bumps;
  let d = `M${at(cx, cy, r, from).join(' ')}`;
  for (let i = 1; i <= bumps; i++) {
    const s = n(r * Math.sin(turn(step / 2)) * 1.08);
    d += `A${s} ${s} 0 0 1 ${at(cx, cy, r, from + step * i).join(' ')}`;
  }
  return `${d}Z`;
}
const marigold = (
  x: number,
  y: number,
  r: number,
  [edge, mid]: [FestiveInk, FestiveInk] = ['marigoldDeep', 'marigold'],
): Shape[] => [
  fill(frill(x, y, r * 0.9, 11), edge),
  fill(frill(x, y, r * 0.64, 9, 20), mid),
  fill(frill(x, y, r * 0.32, 7, 8), 'turmeric'),
];
const flame = (x: number, y: number, h: number): Shape[] => [
  fill(oval(x, y - h * 0.42, h * 0.86), 'flame', 0.14),
  fill(oval(x, y - h * 0.42, h * 0.56), 'flame', 0.2),
  fill(
    `M${n(x)} ${n(y - h)}C${n(x + h * 0.14)} ${n(y - h * 0.66)} ${n(x + h * 0.34)} ${n(y - h * 0.5)} ${n(x + h * 0.27)} ${n(y - h * 0.2)}C${n(x + h * 0.2)} ${n(y + h * 0.05)} ${n(x - h * 0.2)} ${n(y + h * 0.05)} ${n(x - h * 0.27)} ${n(y - h * 0.2)}C${n(x - h * 0.33)} ${n(y - h * 0.48)} ${n(x - h * 0.08)} ${n(y - h * 0.62)} ${n(x)} ${n(y - h)}Z`,
    'marigold',
  ),
  fill(petal(x, y, -90, h * 0.62, h * 0.11, 0.34), 'flame'),
];
/** A clay lamp, its lip to the right; (x, y) is the middle of its rim. */
const diya = (x: number, y: number, w: number): Shape[] => {
  const h = w / 2;
  return [
    fill(
      `M${n(x - h)} ${n(y)}C${n(x - h * 0.92)} ${n(y + h * 0.86)} ${n(x + h * 0.5)} ${n(y + h * 0.9)} ${n(x + h * 1.16)} ${n(y - h * 0.1)}L${n(x + h * 0.7)} ${n(y)}Z`,
      'clay',
    ),
    fill(
      `M${n(x - h)} ${n(y)}C${n(x - h * 0.92)} ${n(y + h * 0.86)} ${n(x - h * 0.1)} ${n(y + h * 0.84)} ${n(x + h * 0.1)} ${n(y + h * 0.66)}C${n(x - h * 0.5)} ${n(y + h * 0.6)} ${n(x - h * 0.7)} ${n(y + h * 0.3)} ${n(x - h * 0.72)} ${n(y)}Z`,
      'clayLight',
    ),
    fill(oval(x, y, h, h * 0.2), 'clayDeep'),
    ...flame(x + h * 0.72, y + h * 0.02, w * 0.56),
  ];
};
const spark = (x: number, y: number, r: number, ink: FestiveInk = 'turmeric', opacity?: number) =>
  fill(
    `M${n(x)} ${n(y - r)}Q${n(x + r * 0.14)} ${n(y - r * 0.14)} ${n(x + r)} ${n(y)}Q${n(x + r * 0.14)} ${n(y + r * 0.14)} ${n(x)} ${n(y + r)}Q${n(x - r * 0.14)} ${n(y + r * 0.14)} ${n(x - r)} ${n(y)}Q${n(x - r * 0.14)} ${n(y - r * 0.14)} ${n(x)} ${n(y - r)}Z`,
    ink,
    opacity,
  );
/** White kolam lines on the floor the scene stands on. */
const floor = (cx: number, y: number, half: number): Shape[] => [
  fill(oval(cx, y, half, half * 0.16), 'cream', 0.1),
  line(oval(cx, y, half * 0.84, half * 0.12), 'cream', 1.4, 0.42),
  ...[-0.56, -0.28, 0, 0.28, 0.56].map((k) =>
    fill(oval(cx + half * k, y + half * 0.005, 1.5, 1.1), 'cream', 0.75),
  ),
];
/** Mango leaves fanned out behind a pot's mouth. */
const leafFan = (x: number, y: number, length: number): Shape[] =>
  [-168, -146, -122, -58, -34, -12].flatMap((deg, i) => [
    fill(petal(x, y, deg, length, length * 0.15, 0.42), i % 2 ? 'leaf' : 'leafDeep'),
    line(`M${n(x)} ${n(y)}L${at(x, y, length * 0.86, deg).join(' ')}`, 'leafLight', 1, 0.8),
  ]);
/** One feather of a peacock, its eye at (x, y), its stem towards (sx, sy). */
const feather = (x: number, y: number, deg: number, r: number, stem: number): Shape[] => {
  const [sx, sy] = at(x, y, stem, deg);
  const from = at(x, y, -r * 1.35, deg);
  return [
    line(`M${n(x)} ${n(y)}L${sx} ${sy}`, 'brass', 1.8),
    fill(petal(sx, sy, deg + 180, stem + r * 1.5, r * 0.92, 0.72), 'leafDeep'),
    ...[-1, 1].flatMap((s) =>
      [0.5, 0.66, 0.8].map((k) => {
        const p = at(x, y, stem * k * 0.9, deg);
        return line(
          `M${p.join(' ')}L${at(p[0], p[1], r * 0.72, deg + 180 - s * 42).join(' ')}`,
          'leaf',
          1.3,
        );
      }),
    ),
    fill(petal(...at(x, y, r * 1.05, deg), deg + 180, r * 2.2, r * 0.78, 0.52), 'leafLight'),
    fill(oval(x, y, r * 0.66), 'brass'),
    fill(oval(...at(x, y, r * 0.08, deg), r * 0.48), 'peacock'),
    fill(oval(...at(x, y, r * 0.16, deg), r * 0.27), 'indigo'),
    fill(oval(from[0], from[1], 0.9), 'leafLight'),
  ];
};
const ring = (cx: number, cy: number, r: number, count: number, size: number, ink: FestiveInk) =>
  fill(
    wheel(count, (deg) => oval(...at(cx, cy, r, deg), size)),
    ink,
  );

// ───────────────────────────── Scenes ─────────────────────────────

/** A brass pot: kalasam, and the pot of the golu. */
const brassPot = (x: number, y: number, w: number): Shape[] => {
  const h = w / 2;
  return [
    fill(
      `M${n(x - h * 0.46)} ${n(y - w * 0.78)}C${n(x - h * 0.34)} ${n(y - w * 0.66)} ${n(x - h * 0.5)} ${n(y - w * 0.62)} ${n(x - h * 0.72)} ${n(y - w * 0.52)}C${n(x - h * 1.16)} ${n(y - w * 0.3)} ${n(x - h * 0.86)} ${n(y)} ${n(x - h * 0.4)} ${n(y)}H${n(x + h * 0.4)}C${n(x + h * 0.86)} ${n(y)} ${n(x + h * 1.16)} ${n(y - w * 0.3)} ${n(x + h * 0.72)} ${n(y - w * 0.52)}C${n(x + h * 0.5)} ${n(y - w * 0.62)} ${n(x + h * 0.34)} ${n(y - w * 0.66)} ${n(x + h * 0.46)} ${n(y - w * 0.78)}Z`,
      'brass',
    ),
    fill(
      `M${n(x + h * 0.46)} ${n(y - w * 0.78)}C${n(x + h * 0.34)} ${n(y - w * 0.66)} ${n(x + h * 0.5)} ${n(y - w * 0.62)} ${n(x + h * 0.72)} ${n(y - w * 0.52)}C${n(x + h * 1.16)} ${n(y - w * 0.3)} ${n(x + h * 0.86)} ${n(y)} ${n(x + h * 0.4)} ${n(y)}H${n(x + h * 0.08)}C${n(x + h * 0.7)} ${n(y - w * 0.14)} ${n(x + h * 0.72)} ${n(y - w * 0.44)} ${n(x + h * 0.2)} ${n(y - w * 0.78)}Z`,
      'brassDeep',
    ),
    fill(petal(x - h * 0.68, y - w * 0.14, -84, w * 0.3, w * 0.045, 0.5), 'brassLight'),
    fill(
      `M${n(x - h * 0.62)} ${n(y - w * 0.84)}H${n(x + h * 0.62)}V${n(y - w * 0.76)}H${n(x - h * 0.62)}Z`,
      'brassLight',
    ),
    line(
      `M${n(x - h * 0.9)} ${n(y - w * 0.3)}C${n(x - h * 0.4)} ${n(y - w * 0.2)} ${n(x + h * 0.4)} ${n(y - w * 0.2)} ${n(x + h * 0.9)} ${n(y - w * 0.3)}`,
      'kumkum',
      2.4,
    ),
    fill(oval(x, y - w * 0.38, w * 0.06), 'kumkum'),
  ];
};

const lotusFlower = (x: number, y: number, s: number): Shape[] => [
  fill([-172, -8].map((deg) => petal(x, y, deg, 62 * s, 12 * s, 0.56)).join(''), 'kumkum', 0.75),
  fill([-152, -28].map((deg) => petal(x, y, deg, 62 * s, 15 * s, 0.56)).join(''), 'rose'),
  fill([-132, -48].map((deg) => petal(x, y, deg, 64 * s, 16 * s, 0.56)).join(''), 'lotus'),
  fill([-112, -68].map((deg) => petal(x, y, deg, 66 * s, 15 * s, 0.56)).join(''), 'rose'),
  fill(petal(x, y, -90, 68 * s, 16 * s, 0.54), 'lotus'),
  fill(petal(x, y - 4 * s, -90, 44 * s, 6 * s, 0.5), 'cream', 0.55),
];

const SCENES: Record<Scene, () => Shape[]> = {
  sparkle: () => [
    ...[
      [84, 58, 46, 16, 'turmeric'],
      [132, 104, 24, 12, 'rose'],
      [34, 106, 20, 10, 'sky'],
    ].flatMap(([x, y, r, count, ink]) => {
      const [cx, cy, size, k] = [x, y, r, count] as number[] as [number, number, number, number];
      return [
        line(
          wheel(
            k,
            (deg, i) =>
              `M${at(cx, cy, size * 0.3, deg).join(' ')}L${at(cx, cy, size * (i % 2 ? 0.66 : 0.92), deg).join(' ')}`,
          ),
          ink as FestiveInk,
          size > 30 ? 2.6 : 2,
        ),
        fill(
          wheel(k, (deg, i) =>
            oval(...at(cx, cy, size * (i % 2 ? 0.76 : 1.03), deg), size * 0.045),
          ),
          'cream',
        ),
      ];
    }),
    spark(84, 58, 12, 'cream'),
    spark(24, 40, 7),
    spark(142, 30, 6, 'cream', 0.8),
    spark(112, 126, 5),
  ],

  pot: () => [
    fill(oval(82, 62, 46), 'marigold', 0.22),
    fill(oval(82, 62, 34), 'marigold', 0.34),
    // Sugar cane on both sides, its leaves over the top.
    ...[
      [18, 128, 34, 18],
      [144, 128, 128, 18],
    ].flatMap(([x1, y1, x2, y2]) => {
      const a = x1!;
      const b = y1!;
      const c = x2!;
      const e = y2!;
      const out = a < 80 ? -1 : 1;
      return [
        line(`M${a} ${b}L${c} ${e}`, 'violet', 6.5),
        line(`M${a - 1.6} ${b}L${c - 1.6} ${e}`, 'rose', 1.4, 0.55),
        line(
          [0.16, 0.34, 0.52, 0.7, 0.88]
            .map((k) => `M${n(a + (c - a) * k - 4)} ${n(b + (e - b) * k)}h8`)
            .join(''),
          'cream',
          1.8,
          0.85,
        ),
        fill(petal(c, e + 6, -90 + out * 62, 40, 3.6, 0.4), 'leaf'),
        fill(petal(c, e + 6, -90 - out * 48, 38, 3.6, 0.4), 'leafDeep'),
        fill(petal(c, e + 8, -90 + out * 18, 32, 3.4, 0.4), 'leafLight'),
      ];
    }),
    ...floor(82, 128, 58),
    // Three stones and the fire.
    fill(`${oval(56, 124, 9, 6)}${oval(108, 124, 9, 6)}`, 'clayDeep'),
    ...flame(72, 127, 17),
    ...flame(92, 127, 17),
    ...flame(82, 128, 21),
    // The pot, and the milk running over its rim.
    fill('M58 72C34 82 36 118 64 118H100C128 118 130 82 106 72Z', 'clay'),
    fill('M58 72C34 82 36 118 64 118H72C50 112 46 84 66 72Z', 'clayLight'),
    fill('M106 72C130 82 128 118 100 118H90C114 110 116 84 98 72Z', 'clayDeep'),
    line('M43 95C62 103 102 103 121 95', 'cream', 2),
    fill(
      [52, 62, 72, 82, 92, 102, 112]
        .map((x, i) => oval(x, 89 + [0, 1.6, 2.6, 3, 2.6, 1.6, 0][i]!, 1.8))
        .join(''),
      'cream',
    ),
    fill('M54 62H110C113 62 113 72 110 72H54C51 72 51 62 54 62Z', 'clayLight'),
    fill(
      'M58 63C56 50 68 52 70 48C74 40 86 42 88 48C94 44 108 50 106 63C106 70 103 78 100 78S97 70 94 70S90 84 86 84S83 70 78 70S73 76 70 76S66 68 63 68S58 68 58 63Z',
      'cream',
    ),
    fill(`${oval(72, 55, 2)}${oval(84, 51, 2.2)}${oval(95, 57, 2)}`, 'turmeric'),
    // Turmeric leaves tied round the neck.
    fill(petal(54, 69, 150, 24, 4.4, 0.45), 'leaf'),
    fill(petal(54, 69, 118, 22, 4, 0.45), 'leafLight'),
    fill(petal(110, 69, 30, 24, 4.4, 0.45), 'leafDeep'),
    fill(petal(110, 69, 62, 22, 4, 0.45), 'leaf'),
  ],

  feathers: () => [
    ...feather(30, 60, 52, 13, 76),
    ...feather(134, 60, 128, 13, 76),
    ...feather(54, 36, 68, 14.5, 90),
    ...feather(110, 36, 112, 14.5, 90),
    ...feather(82, 26, 90, 16, 94),
    line('M66 128L98 112', 'brass', 7),
    line('M66 126L98 110', 'brassLight', 1.8),
    fill([73, 80, 87].map((x) => oval(x, 127.4 - (x - 66) * 0.5, 1.3)).join(''), 'groundNight'),
    ...marigold(82, 118, 11),
    ...marigold(67, 126, 8, ['kumkum', 'rose']),
    ...marigold(98, 124, 8, ['kumkum', 'rose']),
  ],

  ribbons: () => {
    const band = (y: number, ink: FestiveInk, opacity?: number) =>
      fill(
        `M8 ${y + 26}C34 ${y + 10} 56 ${y + 42} 88 ${y + 20}S138 ${y - 10} 176 ${y + 8}V${y + 23}C138 ${y + 5} 124 ${y + 11} 88 ${y + 35}S34 ${y + 25} 8 ${y + 41}L16 ${y + 30}Z`,
        ink,
        opacity,
      );
    return [
      band(32, 'saffron'),
      band(50, 'cream'),
      band(68, 'flagGreen'),
      fill('M88 52C98 46 108 41 120 38V54C108 57 98 62 88 68Z', 'groundNight', 0.14),
      fill('M88 88C98 82 108 77 120 74V90C108 93 98 98 88 104Z', 'groundNight', 0.14),
      // Three birds, for the morning.
      ...[
        [44, 26, 1],
        [72, 16, 0.8],
        [26, 46, 0.64],
      ].map(([x, y, s]) =>
        line(
          `M${n(x! - 11 * s!)} ${n(y! - 4 * s!)}Q${n(x! - 4 * s!)} ${n(y! - 7 * s!)} ${x} ${y}Q${n(x! + 4 * s!)} ${n(y! - 7 * s!)} ${n(x! + 11 * s!)} ${n(y! - 4 * s!)}`,
          'cream',
          2.2,
        ),
      ),
      ...marigold(132, 122, 10),
      ...marigold(112, 128, 8, ['cream', 'white']),
      fill(petal(146, 124, -12, 22, 5), 'leaf'),
      fill(petal(100, 130, 190, 20, 4.6), 'leaf'),
    ];
  },

  lotus: () => [
    ...lotusFlower(82, 104, 1.12),
    fill(oval(82, 112, 66, 11), 'river', 0.85),
    fill(`M82 112L146 105A66 11 0 0 1 128 120Z`, 'peacock', 0.7),
    fill(oval(34, 116, 24, 7), 'leaf'),
    fill('M34 116L58 112A24 7 0 0 1 50 121Z', 'leafDeep'),
    fill(oval(126, 122, 20, 6), 'leafLight'),
    fill('M126 122L106 120A20 6 0 0 1 114 117Z', 'leafDeep'),
    line('M16 129H62M98 131H140', 'cream', 1.4, 0.4),
  ],

  lamp: () => [
    fill(oval(82, 36, 40), 'flame', 0.1),
    // A standing brass lamp with its ring of flames.
    fill(
      'M77 54H87L85.4 64C92 66 92 71 86 73L87.6 92C95 94 95 100 88 102L91 116C108 118 116 124 117 130H47C48 124 56 118 73 116L76 102C69 100 69 94 76.4 92L78 73C72 71 72 66 78.6 64Z',
      'brass',
    ),
    fill(
      'M82 54H87L85.4 64C92 66 92 71 86 73L87.6 92C95 94 95 100 88 102L91 116C108 118 116 124 117 130H92C92 122 86 118 84 116Z',
      'brassDeep',
    ),
    line('M56 125C64 120 72 119 80 118.6', 'brassLight', 1.8),
    ...[-44, -22, 22, 44].flatMap((dx) => flame(82 + dx, 47 - Math.abs(dx) * 0.06, 19)),
    fill('M34 45C40 62 124 62 130 45L122 47C104 52 60 52 42 47Z', 'brass'),
    fill('M100 52C112 51 124 49 130 45C127 54 112 58 94 58Z', 'brassDeep'),
    fill('M42 49C54 55 68 56 78 56', 'brassLight', 0.5),
    fill('M78 46H86L84.5 34C89 32 88 26 82 20C76 26 75 32 79.5 34Z', 'brassLight'),
    ...flame(82, 22, 20),
    ...diya(28, 122, 26),
    ...diya(136, 122, 26),
  ],

  lantern: () => [
    fill('M58 14A46 46 0 1 0 84 88A38 38 0 1 1 58 14Z', 'brassLight'),
    spark(60, 52, 9, 'cream'),
    spark(30, 112, 6, 'cream', 0.8),
    spark(140, 20, 6, 'cream', 0.8),
    line('M112 0V26', 'brass', 2),
    fill('M104 26H120L124 34H100Z', 'brass'),
    fill('M112 26H120L124 34H112Z', 'brassDeep'),
    fill('M98 34H126L134 54V90L126 108H98L90 90V54Z', 'brassDeep'),
    fill('M101 39H110V103H101L95 88V56Z', 'flame'),
    fill('M114 39H123L129 56V88L123 103H114Z', 'marigold'),
    fill(oval(112, 78, 20, 24), 'flame', 0.35),
    ...flame(112, 92, 26),
    line('M95 62H129M95 84H129', 'brassDeep', 1.8),
    fill('M100 108H124L120 117H104Z', 'brass'),
    fill('M112 108H124L120 117H112Z', 'brassDeep'),
    line('M112 117V126', 'brass', 2),
    fill(oval(112, 129, 3.4), 'brassLight'),
  ],

  colours: () => [
    // Powder in the air.
    ...[
      [48, 50, 27, 'rose', 0.9],
      [84, 36, 29, 'turmeric', 0.95],
      [118, 54, 26, 'sky', 0.9],
      [66, 66, 20, 'violet', 0.85],
      [102, 70, 20, 'leafLight', 0.9],
    ].map(([x, y, r, ink, o]) =>
      fill(
        frill(x as number, y as number, r as number, 9, (x as number) * 3),
        ink as FestiveInk,
        o as number,
      ),
    ),
    fill(
      [
        [18, 34, 3],
        [30, 20, 2],
        [140, 28, 3],
        [150, 48, 2],
        [60, 12, 2.4],
        [112, 12, 2],
        [14, 64, 2],
        [146, 74, 2.6],
      ]
        .map(([x, y, r]) => oval(x!, y!, r!))
        .join(''),
      'cream',
      0.85,
    ),
    // Three brass plates of powder, heaped up and crumbling.
    ...(
      [
        [32, 112, 24, 'rose', 'kumkum'],
        [132, 112, 24, 'sky', 'river'],
        [82, 118, 30, 'turmeric', 'marigold'],
      ] as const
    ).flatMap(([x, y, r, top, side]) => [
      fill(
        `M${x - r} ${y}C${n(x - r * 0.8)} ${n(y - r * 0.2)} ${n(x - r * 0.62)} ${n(y - r * 0.34)} ${n(x - r * 0.52)} ${n(y - r * 0.56)}C${n(x - r * 0.4)} ${n(y - r * 0.6)} ${n(x - r * 0.3)} ${n(y - r * 0.9)} ${n(x - r * 0.08)} ${n(y - r * 0.98)}C${n(x + r * 0.12)} ${n(y - r * 1.02)} ${n(x + r * 0.2)} ${n(y - r * 0.76)} ${n(x + r * 0.36)} ${n(y - r * 0.64)}C${n(x + r * 0.5)} ${n(y - r * 0.52)} ${n(x + r * 0.56)} ${n(y - r * 0.3)} ${n(x + r * 0.76)} ${n(y - r * 0.22)}C${n(x + r * 0.88)} ${n(y - r * 0.16)} ${n(x + r * 0.94)} ${n(y - r * 0.06)} ${x + r} ${y}Z`,
        top,
      ),
      fill(
        `M${n(x - r * 0.08)} ${n(y - r * 0.98)}C${n(x + r * 0.12)} ${n(y - r * 1.02)} ${n(x + r * 0.2)} ${n(y - r * 0.76)} ${n(x + r * 0.36)} ${n(y - r * 0.64)}C${n(x + r * 0.5)} ${n(y - r * 0.52)} ${n(x + r * 0.56)} ${n(y - r * 0.3)} ${n(x + r * 0.76)} ${n(y - r * 0.22)}C${n(x + r * 0.88)} ${n(y - r * 0.16)} ${n(x + r * 0.94)} ${n(y - r * 0.06)} ${x + r} ${y}H${n(x + r * 0.3)}C${n(x + r * 0.34)} ${n(y - r * 0.3)} ${n(x + r * 0.1)} ${n(y - r * 0.5)} ${n(x - r * 0.08)} ${n(y - r * 0.98)}Z`,
        side,
        0.75,
      ),
      fill(
        `M${n(x - r * 1.16)} ${y}H${n(x + r * 1.16)}C${n(x + r * 0.9)} ${n(y + r * 0.42)} ${n(x - r * 0.9)} ${n(y + r * 0.42)} ${n(x - r * 1.16)} ${y}Z`,
        'brass',
      ),
      fill(
        `M${n(x + r * 0.2)} ${y}H${n(x + r * 1.16)}C${n(x + r * 0.96)} ${n(y + r * 0.34)} ${n(x + r * 0.3)} ${n(y + r * 0.34)} ${n(x + r * 0.06)} ${n(y + r * 0.31)}C${n(x + r * 0.26)} ${n(y + r * 0.2)} ${n(x + r * 0.26)} ${n(y + r * 0.1)} ${n(x + r * 0.2)} ${y}Z`,
        'brassDeep',
      ),
      line(`M${n(x - r * 1.16)} ${y}H${n(x + r * 1.16)}`, 'brassLight', 2.2),
    ]),
  ],

  eggs: () => [
    ...[-150, -128, -52, -30, -108, -72].map((deg, i) =>
      fill(petal(82, 112, deg, 58, 7, 0.45), i % 2 ? 'leaf' : 'leafDeep'),
    ),
    ...[
      [48, 92, -14, 'lotus', 'rose'],
      [116, 92, 14, 'sky', 'river'],
      [82, 82, 0, 'cream', 'marigold'],
    ].flatMap(([x, y, , ink, mark]) => {
      const c = x as number;
      const e = y as number;
      const egg = `M${c} ${e - 34}C${c + 16} ${e - 34} ${c + 25} ${e - 8} ${c + 25} ${e + 6}A25 25 0 0 1 ${c - 25} ${e + 6}C${c - 25} ${e - 8} ${c - 16} ${e - 34} ${c} ${e - 34}Z`;
      return [
        fill(egg, ink as FestiveInk),
        line(`M${c - 23} ${e - 6}l7.6 -7l7.6 7l7.8 -7l7.8 7l7.6 -7l7.6 7`, mark as FestiveInk, 3),
        fill([-14, 0, 14].map((dx) => oval(c + dx, e + 8, 3)).join(''), mark as FestiveInk),
      ];
    }),
    fill('M22 104H142C140 124 126 132 82 132S24 124 22 104Z', 'clay'),
    line('M26 112C60 120 104 120 138 112M32 121C60 128 104 128 132 121', 'clayLight', 2.4),
    line('M22 104H142', 'clayLight', 4),
  ],

  kalasam: () => [
    ...floor(82, 128, 56),
    ...leafFan(82, 62, 42),
    // The coconut, its tuft up.
    fill(
      'M82 16C88 24 104 32 104 48C104 60 94 66 82 66S60 60 60 48C60 32 76 24 82 16Z',
      'clayDeep',
    ),
    fill('M82 16C76 24 60 32 60 48C60 60 70 66 76 66C66 52 72 30 82 16Z', 'clay'),
    line('M82 14C80 8 84 6 82 2M82 14C86 10 90 10 92 6M82 14C78 10 74 10 72 6', 'brassLight', 1.8),
    fill(oval(84, 46, 4.4), 'kumkum'),
    ...brassPot(82, 126, 66),
    ...marigold(36, 124, 9),
    ...marigold(128, 124, 9),
    ...marigold(22, 130, 6, ['kumkum', 'rose']),
    ...marigold(142, 130, 6, ['kumkum', 'rose']),
  ],

  fruits: () => [
    // A mirror in a brass frame stands behind: the first thing to see that morning.
    fill(oval(82, 48, 32, 38), 'brassDeep'),
    fill(oval(82, 48, 28, 34), 'brassLight'),
    fill(oval(82, 48, 24, 30), 'sky'),
    fill('M66 66L92 22C98 25 102 30 104 37L80 77C74 75 69 71 66 66Z', 'white', 0.4),
    ring(82, 48, 32.4, 20, 1.7, 'marigold'),
    // A hand of bananas.
    ...(
      [
        ['M27 60C12 78 12 100 34 112C22 98 24 80 34 64Z', 'marigold'],
        ['M30 60C22 80 28 102 52 112C38 98 34 82 38 64Z', 'turmeric'],
        ['M33 60C34 82 46 100 70 108C54 94 44 80 43 64Z', 'flame'],
      ] as const
    ).map(([d, ink]) => fill(d, ink)),
    fill('M26 62L31 50L37 50L44 65C38 70 31 68 26 62Z', 'leafDeep'),
    fill('M33 111l5 3l-5 1ZM51 111l5 2l-5 2ZM69 107l5 2l-5 1Z', 'groundEarth'),
    // Two mangoes, the red one in front.
    fill(
      'M128 64C144 62 154 78 150 94C146 110 130 116 120 108C112 102 118 92 116 82C115 72 120 65 128 64Z',
      'leafLight',
    ),
    fill(
      'M128 64C120 65 115 72 116 82C118 92 112 102 120 108C124 98 120 78 128 64Z',
      'flame',
      0.55,
    ),
    fill(
      'M100 76C118 74 130 90 125 104C120 117 102 119 90 111C80 104 88 96 87 88C86 81 92 77 100 76Z',
      'marigold',
    ),
    fill('M100 76C92 77 86 81 87 88C88 96 80 104 90 111C94 102 92 86 100 76Z', 'turmeric'),
    fill(
      'M108 77C122 82 130 92 125 104C121 114 110 118 100 116C116 110 120 92 108 77Z',
      'kumkum',
      0.6,
    ),
    fill(petal(101, 77, -140, 21, 4.6), 'leaf'),
    fill(petal(129, 65, -62, 20, 4.4), 'leaf'),
    ...marigold(66, 108, 9),
    ...marigold(126, 112, 8, ['kumkum', 'rose']),
    fill('M8 112H156C152 126 126 132 82 132S12 126 8 112Z', 'brass'),
    fill('M96 112H156C152 126 126 132 82 132C96 128 100 120 96 112Z', 'brassDeep'),
    line('M8 112H156', 'brassLight', 3),
  ],

  chariot: () => [
    fill('M82 6C92 22 108 30 110 52H54C56 30 72 22 82 6Z', 'kumkum'),
    fill('M82 6C88 22 92 32 92 52H72C72 32 76 22 82 6Z', 'turmeric'),
    fill('M82 6C92 22 108 30 110 52H100C98 32 90 20 82 6Z', 'kumkumDeep'),
    line('M82 6V-2', 'brass', 2),
    fill('M82 -2L98 4L82 9Z', 'marigold'),
    fill(
      [0, 1, 2, 3, 4, 5, 6].map((i) => `M${51 + i * 9} 52h9a4.5 7 0 0 1 -9 0Z`).join(''),
      'cream',
    ),
    fill('M58 56H64V90H58ZM100 56H106V90H100Z', 'brass'),
    fill('M66 66C66 56 98 56 98 66V90H66Z', 'groundMaroon', 0.8),
    ...lotusFlower(82, 90, 0.32),
    fill('M44 88H120L126 102H38Z', 'brass'),
    fill('M84 88H120L126 102H84Z', 'brassDeep'),
    fill('M34 102H130V109H34Z', 'kumkum'),
    ...[
      [52, 114],
      [112, 114],
    ].flatMap(([x, y]) => [
      fill(oval(x!, y!, 18), 'clayDeep'),
      fill(oval(x!, y!, 14), 'turmeric'),
      line(
        wheel(8, (deg) => `M${x} ${y}L${at(x!, y!, 14, deg).join(' ')}`),
        'clayDeep',
        2.4,
      ),
      fill(oval(x!, y!, 4.4), 'kumkum'),
    ]),
    line('M8 132H156', 'cream', 1.6, 0.45),
  ],

  river: () => [
    fill('M14 70A68 68 0 0 1 150 70Z', 'marigold', 0.2),
    fill(oval(92, 56, 23), 'marigold', 0.5),
    fill(oval(92, 56, 17), 'turmeric'),
    fill('M14 72C26 54 44 64 62 60S104 52 122 58S144 62 150 72V78H14Z', 'leafDeep'),
    fill('M14 74C26 66 40 72 56 68S78 70 86 78H14Z', 'leaf'),
    fill('M14 76H150C149 112 120 138 82 138S15 112 14 76Z', 'river'),
    fill('M78 76H106L114 92H70Z', 'turmeric', 0.5),
    fill('M72 96H114L118 103H67Z', 'turmeric', 0.3),
    line(
      'M22 90C32 86 40 93 52 89M122 92C130 88 136 94 143 90M30 112C40 108 46 115 56 111M112 120C120 116 126 121 132 118',
      'sky',
      2,
      0.75,
    ),
    // Lamps set afloat on leaves.
    ...[
      [46, 100, 26],
      [112, 106, 24],
      [78, 122, 30],
    ].flatMap(([x, y, w]) => [
      fill(petal(x! - w! * 0.95, y! + w! * 0.24, 0, w! * 1.9, w! * 0.17, 0.5), 'leafLight'),
      ...diya(x!, y!, w! * 0.84),
    ]),
  ],

  rakhi: () => [
    line('M-8 96C20 62 40 62 54 68M110 68C126 62 144 62 172 30', 'kumkum', 4.4),
    line('M-8 102C22 68 40 66 54 71M110 66C126 58 144 56 172 24', 'turmeric', 2.2),
    ...[
      [20, 79],
      [34, 69],
      [134, 60],
      [150, 50],
    ].flatMap(([x, y]) => [
      fill(oval(x!, y!, 5), 'brass'),
      fill(oval(x! - 1.2, y! - 1.4, 1.7), 'brassLight'),
    ]),
    fill(
      wheel(16, (deg) => petal(82, 68, deg, 37, 5.6, 0.62)),
      'kumkum',
    ),
    fill(
      wheel(16, (deg) => petal(82, 68, deg, 30, 4.6, 0.62), -78.75),
      'marigold',
    ),
    fill(oval(82, 68, 19), 'kumkumDeep'),
    ring(82, 68, 19, 18, 2.2, 'brassLight'),
    fill(
      wheel(8, (deg) => petal(82, 68, deg, 15.5, 3.8, 0.6)),
      'turmeric',
    ),
    fill(oval(82, 68, 5.4), 'cream'),
    line('M74 102L68 132M82 104V136M90 102L96 132', 'turmeric', 2),
    fill(
      'M64 126L72 127L69 142L60 141ZM78 128H86L87 144H77ZM92 127L100 126L104 141L95 142Z',
      'kumkum',
    ),
  ],

  kolukattai: () => [
    // Steamed dumplings, heaped on a plantain leaf.
    ...[
      [82, 52, 20],
      [63, 77, 20],
      [101, 77, 20],
      [46, 101, 20],
      [118, 101, 20],
      [82, 103, 22],
    ].flatMap(([x, y, r]): Shape[] => {
      const c = x!;
      const e = y!;
      const s = r!;
      return [
        {
          stroke: 'groundMaroon',
          width: 2.4,
          fill: 'cream',
          d: `M${c} ${n(e - s * 1.3)}C${n(c + s * 0.2)} ${n(e - s * 0.8)} ${n(c + s)} ${n(e - s * 0.5)} ${c + s} ${n(e + s * 0.24)}C${c + s} ${n(e + s * 0.72)} ${c - s} ${n(e + s * 0.72)} ${c - s} ${n(e + s * 0.24)}C${c - s} ${n(e - s * 0.5)} ${n(c - s * 0.2)} ${n(e - s * 0.8)} ${c} ${n(e - s * 1.3)}Z`,
        },
        line(
          [-0.62, -0.32, 0, 0.32, 0.62]
            .map(
              (k) =>
                `M${c} ${n(e - s * 1.1)}C${n(c + s * k * 0.5)} ${n(e - s * 0.6)} ${n(c + s * k * 1.2)} ${n(e - s * 0.2)} ${n(c + s * k * 1.2)} ${n(e + s * 0.42)}`,
            )
            .join(''),
          'brass',
          1.3,
          0.75,
        ),
      ];
    }),
    fill('M4 112C30 104 134 104 160 112C146 130 110 134 82 134S18 130 4 112Z', 'leaf'),
    fill('M4 112C30 120 134 120 160 112C146 130 110 134 82 134S18 130 4 112Z', 'leafDeep'),
    line('M8 113C40 120 124 120 156 113', 'leafLight', 1.8),
    ...marigold(24, 108, 10, ['kumkum', 'kumkum']),
    ...marigold(140, 108, 10),
    line(
      'M132 92C136 80 142 74 150 70M136 92C142 84 148 80 156 80M128 92C128 80 132 70 138 62',
      'leafLight',
      2,
    ),
  ],

  pookalam: () => [
    fill(frill(82, 70, 58, 24), 'marigold'),
    fill(oval(82, 70, 53), 'kumkumDeep'),
    fill(
      wheel(12, (deg) => petal(82, 70, deg, 53, 10, 0.68)),
      'turmeric',
    ),
    fill(
      wheel(12, (deg) => petal(82, 70, deg, 42, 6.4, 0.66)),
      'kumkum',
    ),
    fill(oval(82, 70, 30), 'cream'),
    fill(
      wheel(8, (deg) => petal(82, 70, deg, 29, 7.6, 0.62)),
      'leaf',
    ),
    fill(
      wheel(8, (deg) => petal(82, 70, deg, 25, 5, 0.62), -67.5),
      'violet',
    ),
    ...marigold(82, 70, 11),
    ring(82, 70, 53, 24, 1.5, 'cream'),
  ],

  golu: () => {
    const doll = (
      x: number,
      y: number,
      s: number,
      dress: FestiveInk,
      shawl: FestiveInk,
    ): Shape[] => [
      fill(
        `M${n(x - 8 * s)} ${y}C${n(x - 9 * s)} ${n(y - 12 * s)} ${n(x - 5 * s)} ${n(y - 17 * s)} ${x} ${n(y - 17 * s)}S${n(x + 9 * s)} ${n(y - 12 * s)} ${n(x + 8 * s)} ${y}Z`,
        dress,
      ),
      fill(
        `M${n(x - 5.6 * s)} ${n(y - 15 * s)}C${n(x + 2 * s)} ${n(y - 13 * s)} ${n(x + 6 * s)} ${n(y - 6 * s)} ${n(x + 8 * s)} ${y}H${n(x + 2 * s)}C${n(x + 2 * s)} ${n(y - 7 * s)} ${n(x - 2 * s)} ${n(y - 12 * s)} ${n(x - 5.6 * s)} ${n(y - 15 * s)}Z`,
        shawl,
      ),
      fill(oval(x, y - 22 * s, 5.6 * s), 'clayLight'),
      fill(
        `M${n(x - 5.8 * s)} ${n(y - 22 * s)}A5.8 5.8 0 0 1 ${n(x + 5.8 * s)} ${n(y - 22 * s)}C${n(x + 3 * s)} ${n(y - 25 * s)} ${n(x - 3 * s)} ${n(y - 25 * s)} ${n(x - 5.8 * s)} ${n(y - 22 * s)}Z`,
        'groundEarth',
      ),
      fill(oval(x, y - 28.6 * s, 2.3 * s), 'groundEarth'),
    ];
    return [
      // Three steps with a bordered cloth.
      fill('M40 46H124V72H40Z', 'kumkum'),
      fill('M26 72H138V100H26Z', 'kumkumDeep'),
      fill('M12 100H152V132H12Z', 'kumkum'),
      line('M40 48.5H124M26 74.5H138M12 102.5H152', 'turmeric', 4),
      fill(
        [
          ...[47, 57, 67, 77, 87, 97, 107, 117].map((x) => oval(x, 56, 1.5)),
          ...[34, 46, 58, 70, 82, 94, 106, 118, 130].map((x) => oval(x, 82, 1.5)),
          ...[20, 34, 48, 62, 76, 90, 104, 118, 132, 144].map((x) => oval(x, 111, 1.5)),
        ].join(''),
        'turmeric',
      ),
      ...brassPot(82, 46, 22),
      fill([-150, -120, -60, -30].map((deg) => petal(82, 28, deg, 14, 2.6)).join(''), 'leaf'),
      fill(oval(82, 22, 5), 'clay'),
      ...doll(54, 46, 0.86, 'leaf', 'turmeric'),
      ...doll(110, 46, 0.86, 'violet', 'rose'),
      ...doll(44, 72, 0.9, 'marigold', 'kumkum'),
      ...doll(120, 72, 0.9, 'peacock', 'turmeric'),
      ...doll(28, 100, 0.94, 'rose', 'violet'),
      ...doll(136, 100, 0.94, 'leafLight', 'kumkum'),
      ...diya(66, 126, 22),
      ...diya(96, 126, 22),
    ];
  },

  diyas: () => [
    spark(30, 30, 7),
    spark(138, 24, 8),
    spark(112, 46, 4.4, 'cream'),
    spark(54, 50, 4, 'cream'),
    spark(84, 16, 5, 'cream', 0.85),
    ...floor(82, 128, 72),
    ...diya(26, 108, 30),
    ...diya(130, 108, 30),
    ...diya(76, 100, 58),
    fill([60, 68, 76, 84].map((x, i) => oval(x, 111 + [0, 2, 2.4, 1][i]!, 1.7)).join(''), 'cream'),
  ],

  tree: () => [
    fill('M74 116H90V132H74Z', 'clayDeep'),
    fill(
      'M82 18C92 34 102 42 110 48C104 50 100 50 98 50C106 64 118 72 126 78C118 81 112 81 109 80C118 96 130 106 140 112C110 122 54 122 24 112C34 106 46 96 55 80C52 81 46 81 38 78C46 72 58 64 66 50C64 50 60 50 54 48C62 42 72 34 82 18Z',
      'leaf',
    ),
    fill(
      'M82 18C92 34 102 42 110 48C104 50 100 50 98 50C106 64 118 72 126 78C118 81 112 81 109 80C118 96 130 106 140 112C124 118 106 119 92 119C104 84 92 46 82 18Z',
      'leafDeep',
    ),
    line(
      'M60 58C76 66 92 64 104 56M46 88C72 100 102 98 120 84M34 110C66 118 100 118 130 108',
      'turmeric',
      2,
      0.9,
    ),
    fill(
      `${oval(70, 46, 3.6)}${oval(96, 72, 4)}${oval(64, 80, 4)}${oval(108, 103, 4.4)}${oval(56, 106, 4.4)}`,
      'kumkum',
    ),
    fill(`${oval(88, 52, 3.4)}${oval(80, 96, 4)}${oval(76, 68, 3.4)}`, 'brassLight'),
    fill(
      wheel(5, (deg) => petal(82, 16, deg, 15, 4.6, 0.3)),
      'flame',
    ),
    fill(oval(82, 16, 4.4), 'flame'),
    spark(22, 34, 6, 'cream', 0.9),
    spark(142, 44, 7, 'cream', 0.9),
    spark(134, 14, 4, 'cream', 0.7),
    fill('M104 116H132V134H104Z', 'kumkum'),
    fill('M115 116H121V134H115Z', 'turmeric'),
    fill('M34 120H56V134H34Z', 'peacock'),
    fill('M42 120H47V134H42Z', 'cream'),
  ],
};

// ───────────────────────────── Garlands ─────────────────────────────

/** A cord that hangs between two knots at the top, one repeat wide. */
const cord = (dip: number, ink: FestiveInk = 'brassDeep') =>
  line(`M0 1.5Q60 ${dip * 2} 120 1.5`, ink, 1.8);
/** Height of that cord at x. */
const sag = (x: number, dip: number) => {
  const u = x / 120;
  return 2 * u * (1 - u) * dip * 2 + 1.5 * (1 - 2 * u * (1 - u));
};

const GARLANDS: Record<Garland, () => Shape[]> = {
  // Mango leaves on a string with a marigold between them: the door on a good day.
  mango: () => [
    line('M0 3H120', 'leafDeep', 2),
    ...[10, 30, 50, 70, 90, 110].flatMap((x, i) => [
      fill(petal(x, 2, 90, i % 2 ? 33 : 36, 7, 0.42), i % 2 ? 'leaf' : 'leafDeep'),
      line(`M${x} 4V${i % 2 ? 30 : 33}`, 'leafLight', 1.1),
    ]),
    ...[0, 20, 40, 60, 80, 100, 120].flatMap((x, i) =>
      marigold(x, 5.5, 6, i % 2 ? ['marigoldDeep', 'marigold'] : ['kumkum', 'rose']),
    ),
  ],
  marigold: () => [
    ...[10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110].flatMap((x, i) =>
      marigold(
        x,
        sag(x, 21),
        6.3,
        i % 3 === 1 ? ['turmeric', 'flame'] : ['marigoldDeep', 'marigold'],
      ),
    ),
    ...[0, 120].flatMap((x) => [
      ...marigold(x, 11, 6.3),
      ...marigold(x, 21, 6.3, ['turmeric', 'flame']),
      fill(petal(x, 25, 90, 14, 4.2, 0.4), 'leaf'),
      ...marigold(x, 2, 8, ['kumkum', 'rose']),
    ]),
  ],
  lamps: () => [
    cord(9),
    ...[20, 60, 100].flatMap((x, i) => {
      const y = sag(x, 9) + (i === 1 ? 17 : 13);
      return [
        line(
          `M${x} ${n(sag(x, 9))}L${x - 9} ${n(y)}M${x} ${n(sag(x, 9))}L${x + 9} ${n(y)}`,
          'brass',
          1,
        ),
        fill(
          `M${x - 11} ${n(y)}H${x + 11}C${x + 10} ${n(y + 9)} ${x - 10} ${n(y + 9)} ${x - 11} ${n(y)}Z`,
          'brass',
        ),
        fill(
          `M${x + 1} ${n(y)}H${x + 11}C${x + 10} ${n(y + 9)} ${x} ${n(y + 8)} ${x - 1} ${n(y + 6.6)}Z`,
          'brassDeep',
        ),
        ...flame(x, y + 0.6, 12),
      ];
    }),
    ...[0, 40, 80, 120].flatMap((x) => marigold(x, x % 120 === 0 ? 3 : sag(x, 9), 5.4)),
  ],
  lanterns: () => [
    cord(8),
    ...[30, 90].flatMap((x) => {
      const y = sag(x, 8);
      return [
        line(`M${x} ${n(y)}v5`, 'brass', 1.4),
        fill(`M${x - 4} ${n(y + 5)}h8l2 3h-12Z`, 'brassDeep'),
        fill(`M${x - 6} ${n(y + 8)}h12l3 8l-3 10h-12l-3 -10Z`, x === 30 ? 'river' : 'kumkum'),
        fill(`M${x - 2.6} ${n(y + 9.4)}h5.2l1.2 7l-1.2 8h-5.2l-1.2 -8Z`, 'flame'),
        fill(`M${x - 4} ${n(y + 26)}h8l-2 3h-4Z`, 'brassDeep'),
      ];
    }),
    fill(`M57 ${n(sag(60, 8) + 3)}a8 8 0 1 0 9 11a6.6 6.6 0 1 1 -9 -11Z`, 'brass'),
    line(`M60 ${n(sag(60, 8))}v4`, 'brass', 1.2),
    spark(4, 15, 6, 'brass'),
    spark(116, 15, 6, 'brass'),
    line('M4 1V10M116 1V10', 'brass', 1),
  ],
  // Three colours as cloth, without a flag and without the wheel.
  bunting: () => [
    ...[0, 1, 2, 3, 4, 5].map((i) => {
      const a = i * 20 + 1.5;
      const b = a + 17;
      const ya = sag(a, 7);
      const yb = sag(b, 7);
      return fill(
        `M${a} ${n(ya)}L${b} ${n(yb)}L${n((a + b) / 2)} ${n((ya + yb) / 2 + 25)}Z`,
        (['saffron', 'cream', 'flagGreen'] as const)[i % 3]!,
      );
    }),
    ...[1, 4].map((i) => {
      const a = i * 20 + 1.5;
      const b = a + 17;
      return line(
        `M${a} ${n(sag(a, 7))}L${n((a + b) / 2)} ${n((sag(a, 7) + sag(b, 7)) / 2 + 25)}L${b} ${n(sag(b, 7))}`,
        'brass',
        0.9,
        0.7,
      );
    }),
    cord(7, 'brassDeep'),
  ],
  stars: () => [
    cord(8, 'leafDeep'),
    ...[12, 24, 36, 48, 60, 72, 84, 96, 108].map((x, i) =>
      fill(petal(x, sag(x, 8) - 1, i % 2 ? 62 : 118, 11, 3, 0.45), i % 2 ? 'leaf' : 'leafDeep'),
    ),
    ...[
      [20, 11, 'kumkum'],
      [100, 11, 'kumkum'],
      [60, 15, 'brass'],
    ].flatMap(([x, drop, ink]) => {
      const c = x as number;
      const y = sag(c, 8) + (drop as number);
      return [
        line(`M${c} ${n(sag(c, 8))}V${n(y - 6)}`, 'brassDeep', 1),
        fill(oval(c, y, 6.4), ink as FestiveInk),
        fill(oval(c - 2, y - 2.2, 1.9), 'cream', 0.7),
      ];
    }),
    ...[40, 80].flatMap((x) => [
      line(`M${x} ${n(sag(x, 8))}V${n(sag(x, 8) + 7)}`, 'brassDeep', 1),
      fill(
        wheel(5, (deg) => petal(x, sag(x, 8) + 15, deg, 9, 3, 0.3)),
        'marigold',
      ),
    ]),
    fill(
      wheel(5, (deg) => petal(0, 12, deg, 9, 3, 0.3)) +
        wheel(5, (deg) => petal(120, 12, deg, 9, 3, 0.3)),
      'marigold',
    ),
  ],
  // Jasmine buds, close together, with a lotus hanging at each knot.
  petals: () => [
    cord(12, 'leaf'),
    ...[16, 27, 38, 49, 60, 71, 82, 93, 104].flatMap((x) => {
      const y = sag(x, 12);
      return [
        fill(`${petal(x, y, 46, 10.5, 3.2, 0.62)}${petal(x, y, 134, 10.5, 3.2, 0.62)}`, 'rose'),
        fill(petal(x, y - 0.5, 90, 12, 3, 0.62), 'lotus'),
        fill(oval(x, y, 2.1), 'leaf'),
      ];
    }),
    ...[0, 120].flatMap((x) => [
      line(`M${x} 0V12`, 'leaf', 1.6),
      ...[-46, 46, -24, 24, 0].map((k, i) =>
        fill(
          petal(x, 9, 90 + k, 20, 5, 0.52),
          (['kumkum', 'kumkum', 'rose', 'rose', 'lotus'] as const)[i]!,
        ),
      ),
      fill(oval(x, 9, 3), 'leafDeep'),
    ]),
  ],
  tassels: () => [
    cord(9, 'kumkum'),
    ...(
      [
        [10, 'rose'],
        [30, 'marigold'],
        [50, 'leafLight'],
        [70, 'river'],
        [90, 'violet'],
        [110, 'kumkum'],
      ] as const
    ).flatMap(([x, ink]) => {
      const y = sag(x, 9);
      return [
        fill(oval(x, y + 3, 3.4), 'brass'),
        fill(
          `M${x - 3.4} ${n(y + 6)}H${x + 3.4}L${x + 5.4} ${n(y + 24)}Q${x} ${n(y + 27)} ${x - 5.4} ${n(y + 24)}Z`,
          ink,
        ),
        line(
          `M${x - 1.5} ${n(y + 10)}L${x - 2.4} ${n(y + 24)}M${x + 1.5} ${n(y + 10)}L${x + 2.4} ${n(y + 24)}`,
          'cream',
          0.8,
          0.55,
        ),
        fill(`M${x - 4} ${n(y + 6)}H${x + 4}V${n(y + 9)}H${x - 4}Z`, 'turmeric'),
      ];
    }),
    ...[0, 120].flatMap((x) => marigold(x, 4, 7)),
  ],
};

const kept = new Map<string, Shape[]>();
const once = (key: string, make: () => Shape[]) => {
  const had = kept.get(key);
  if (had) return had;
  const shapes = make();
  kept.set(key, shapes);
  return shapes;
};

/** The shapes of a scene, drawn the first time they are asked for. */
export const sceneShapes = (scene: Scene) => once(`scene ${scene}`, SCENES[scene]);
export const garlandShapes = (garland: Garland) => once(`garland ${garland}`, GARLANDS[garland]);
