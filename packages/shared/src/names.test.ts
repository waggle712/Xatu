import { describe, expect, it } from 'vitest';
import { givenName } from './names.ts';

describe('givenName', () => {
  it.each([
    ['Meena', 'Meena'],
    ['Meena Kumari', 'Meena'],
    ['S. Meena', 'Meena'],
    ['S Meena', 'Meena'],
    ['K.R. Anand', 'Anand'],
    ['Meena S', 'Meena'],
    ['எஸ். மீனா', 'மீனா'],
    ['  Meena  ', 'Meena'],
    ['S.', 'S.'],
  ])('greets %s as %s', (name, expected) => expect(givenName(name)).toBe(expected));

  it('has nothing to greet without a name', () => {
    expect(givenName(null)).toBeNull();
    expect(givenName('   ')).toBeNull();
  });
});
