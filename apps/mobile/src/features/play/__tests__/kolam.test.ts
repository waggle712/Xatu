import {
  EMPTY,
  endOf,
  hint,
  isDone,
  isStuck,
  KOLAM_SIZE,
  KOLAMS,
  kolamAt,
  kolamOf,
  reach,
  undo,
} from '../kolam';

const all = Array.from({ length: KOLAMS }, (_, i) => [i, kolamAt(i)] as const);

describe('the kolam of the day', () => {
  it.each(all)('figure %i can be drawn to the end by following the hints, from any dot', (_, k) => {
    for (let start = 0; start < k.dots.length; start++) {
      let drawing = reach(k, EMPTY, start);
      for (let i = 0; i < k.lines.length; i++) {
        const next = hint(k, drawing);
        expect(next).not.toBeNull();
        drawing = reach(k, drawing, next!);
      }
      expect(isDone(k, drawing)).toBe(true);
    }
  });

  it.each(all)(
    'figure %i fits a phone: 12 to 32 lines, dots a finger apart, inside the square',
    (_, k) => {
      expect(k.lines.length).toBeGreaterThanOrEqual(12);
      expect(k.lines.length).toBeLessThanOrEqual(32);
      k.dots.forEach(([x, y], i) => {
        expect(Math.min(x, y, KOLAM_SIZE - x, KOLAM_SIZE - y)).toBeGreaterThanOrEqual(20);
        for (const [x2, y2] of k.dots.slice(i + 1)) {
          expect(Math.hypot(x - x2, y - y2)).toBeGreaterThanOrEqual(48);
        }
      });
    },
  );

  it('is the same for everyone on one day, and another one the next day', () => {
    expect(kolamOf('2027-01-15')).toEqual(kolamOf('2027-01-15'));
    expect(kolamOf('2027-01-15')).not.toEqual(kolamOf('2027-01-16'));
    // Also before the first Monday it counts from.
    expect(kolamOf('2026-12-31').lines.length).toBeGreaterThan(0);
  });

  it('draws a line only along the figure, never twice, and takes it back', () => {
    const k = kolamAt(0);
    const began = reach(k, EMPTY, 1);
    const one = reach(k, began, 0);
    expect(one.drawn).toHaveLength(1);
    expect(endOf(k, one)).toBe(0);
    // Dots that are not joined: nothing happens once something is drawn.
    const across = reach(k, reach(k, began, 2), 4);
    expect(across.drawn).toHaveLength(1);
    // The pair of lines of one petal, then no third one.
    const two = reach(k, one, 1);
    expect(new Set(two.drawn).size).toBe(2);
    expect(reach(k, two, 0).drawn).toHaveLength(2);
    expect(undo(two)).toEqual(one);
    expect(undo(began)).toEqual(EMPTY);
  });

  it('lets someone begin at another dot while nothing is drawn', () => {
    const k = kolamAt(0);
    expect(reach(k, reach(k, EMPTY, 1), 3)).toEqual({ start: 3, drawn: [] });
  });

  it('says so when no line leads on, and the hint asks to go back', () => {
    const k = kolamAt(1); // five petals and a star
    // All petals from the middle, which ends in the middle with the star still to draw.
    let drawing = reach(k, EMPTY, 0);
    for (const dot of [1, 2, 3, 4, 5]) drawing = reach(k, reach(k, drawing, dot), 0);
    expect(drawing.drawn).toHaveLength(10);
    expect(isStuck(k, drawing)).toBe(true);
    expect(hint(k, drawing)).toBeNull();
  });
});
