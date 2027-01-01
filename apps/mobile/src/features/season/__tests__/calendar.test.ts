import { festive, type FestiveInk } from '@xatu/ui';
import en from '../../../locales/en.json';
import ta from '../../../locales/ta.json';
import { garlandShapes, sceneShapes } from '../art';
import { daysUntil, FESTIVALS, festivalsFrom, festivalsOn, todayInIndia } from '../calendar';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: FestiveInk, b: FestiveInk) => {
  const [hi, lo] = [luminance(festive[a]), luminance(festive[b])].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('the festivals of the year', () => {
  it.each(FESTIVALS.map((f) => [f.id, f] as const))('%s is complete', (id, f) => {
    for (const day of [f.from, f.day, f.to]) expect(day).toMatch(/^202[67]-\d\d-\d\d$/);
    expect(f.from <= f.day && f.day <= f.to).toBe(true);
    // A look stays at most two and a half weeks, so that it is still something special.
    expect(daysUntil(f.to, f.from)).toBeLessThanOrEqual(17);
    expect(sceneShapes(f.scene).length).toBeGreaterThan(5);
    expect(garlandShapes(f.garland).length).toBeGreaterThan(5);
    for (const words of [en, ta]) {
      expect(words.season[id].name).toBeTruthy();
      expect(words.season[id].greet).toBeTruthy();
    }
    // Words in cream, and the underlined line in flame.
    expect(contrast('cream', f.ground)).toBeGreaterThanOrEqual(7);
    expect(contrast('flame', f.ground)).toBeGreaterThanOrEqual(4.5);
  });

  it('is in the order of the year, each festival once', () => {
    const days = FESTIVALS.map((f) => f.day);
    expect(days).toEqual([...days].sort());
    expect(new Set(FESTIVALS.map((f) => f.id)).size).toBe(FESTIVALS.length);
  });

  it('never has more than two on one day, the nearest first', () => {
    for (let t = Date.parse('2026-12-31'); t <= Date.parse('2027-12-31'); t += 86_400_000) {
      const on = festivalsOn(new Date(t).toISOString().slice(0, 10));
      expect(on.length).toBeLessThanOrEqual(2);
      expect(on.map((f) => f.day)).toEqual(on.map((f) => f.day).sort());
    }
  });

  it('shows nothing festive on the days of mourning', () => {
    expect(festivalsOn('2027-03-26')).toEqual([]); // Good Friday
    expect(festivalsOn('2027-06-16')).toEqual([]); // Muharram
  });

  it('ends quietly after the last line', () => {
    expect(festivalsOn('2028-01-05')).toEqual([]);
    expect(festivalsFrom('2028-01-05')).toEqual([]);
  });

  it('counts days in India, wherever the phone is', () => {
    expect(todayInIndia(Date.parse('2027-01-14T18:29:59Z'))).toBe('2027-01-14');
    expect(todayInIndia(Date.parse('2027-01-14T18:30:00Z'))).toBe('2027-01-15');
    expect(daysUntil('2027-01-15', '2027-01-07')).toBe(8);
  });
});
