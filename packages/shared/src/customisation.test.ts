import { describe, expect, it } from 'vitest';
import {
  customiseEstimate,
  customiseLines,
  customiseProblems,
  type CustomiseSettings,
  customiseSettingsSchema,
} from './customisation.ts';

const base: CustomiseSettings = {
  enabled: true,
  description: null,
  options: [
    {
      id: 'c',
      kind: 'colour',
      label: null,
      required: true,
      choices: [
        { id: 'r', label: 'Red', extraPaise: 0 },
        { id: 'g', label: 'Gold', extraPaise: 5_000 },
      ],
    },
  ],
  text: { label: null, maxLength: 5, required: true, extraPaise: 2_000 },
  photo: 'required',
  allowNote: false,
  feePaise: 1_000,
  minDays: 2,
  maxDays: 4,
  restrictions: null,
};

describe('customise settings', () => {
  const ok = (patch: object) => customiseSettingsSchema.safeParse({ ...base, ...patch }).success;
  it('needs sensible days, named options and something to change', () => {
    expect(ok({})).toBe(true);
    expect(ok({ minDays: 5 })).toBe(false);
    expect(ok({ options: [{ ...base.options[0], kind: 'other' }] })).toBe(false);
    expect(ok({ options: [base.options[0], base.options[0]] })).toBe(false);
    const nothing = { options: [], text: null, photo: 'off', allowNote: false };
    expect(ok(nothing)).toBe(false);
    expect(ok({ ...nothing, enabled: false })).toBe(true);
    expect(ok({ feePaise: -1 })).toBe(false);
  });
});

describe('what the buyer picked', () => {
  it('lists every problem in form order', () => {
    expect(customiseProblems(base, { choices: {} })).toEqual([
      { field: 'option:c', problem: 'missing' },
      { field: 'text', problem: 'missing' },
      { field: 'photo', problem: 'missing' },
    ]);
    expect(
      customiseProblems(base, {
        choices: { c: 'x', z: 'y' },
        text: 'Meenakshi',
        note: 'Hi',
        photoId: 'p',
      }),
    ).toEqual([
      { field: 'option:c', problem: 'unknown' },
      { field: 'option:z', problem: 'unknown' },
      { field: 'text', problem: 'too_long' },
      { field: 'note', problem: 'unknown' },
    ]);
    expect(customiseProblems(base, { choices: { c: 'g' }, text: 'Meena', photoId: 'p' })).toEqual(
      [],
    );
  });

  it('adds the fee and every extra, for all pieces', () => {
    const lines = customiseLines(base, { choices: { c: 'g' }, text: ' Meena ' }, '1 kg');
    expect(lines).toEqual([
      { kind: 'variant', label: null, value: '1 kg', extraPaise: 0 },
      { kind: 'colour', label: null, value: 'Gold', extraPaise: 5_000 },
      { kind: 'text', label: null, value: 'Meena', extraPaise: 2_000 },
    ]);
    expect(customiseEstimate(45_000, base.feePaise, lines, 3)).toBe(159_000);
    // No text: its extra is not charged.
    expect(customiseLines(base, { choices: { c: 'r' } }, null)).toHaveLength(1);
  });
});
