import { countOf } from './count';

test('a counter never shows a number it does not know', () => {
  expect(countOf(undefined)).toBe('–');
  expect(countOf(undefined, true)).toBe('–');
  expect(countOf(0)).toBe('0');
  expect(countOf(3)).toBe('3');
  expect(countOf(50, true)).toBe('50+');
});
