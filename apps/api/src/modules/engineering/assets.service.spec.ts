import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssetsService, istDay, ownAddress } from './assets.service.js';
import { expected, monthsBefore } from './costs.service.js';

describe('Looking at an address', () => {
  afterEach(() => vi.restoreAllMocks());

  it('goes only to our own domain', () => {
    const at = (name: string, kind = 'subdomain') => ownAddress({ kind, name });
    expect(at('api-staging.varorapp.com')).toBe('api-staging.varorapp.com');
    expect(at(' Varorapp.com ', 'domain')).toBe('varorapp.com');
    for (const name of [
      'localhost',
      '169.254.169.254',
      '10.0.0.1',
      'evilvarorapp.com',
      'varorapp.com.evil.example',
      'varorapp.com/../x',
      'varorapp.com:22',
      'me@varorapp.com',
      '',
    ])
      expect(at(name), name).toBeNull();
    expect(at('varorapp.com', 'server')).toBeNull();
  });

  it('never shows a value in the list of what is set up', () => {
    const setup = new AssetsService(null as never, null as never, null as never).setup();
    const items = setup.groups.flatMap((g) => g.items);
    expect(items.length).toBeGreaterThan(10);
    for (const i of items) {
      expect(Object.keys(i).sort()).toEqual(['key', 'note', 'set']);
      expect(typeof i.set).toBe('boolean');
    }
    expect(JSON.stringify(setup)).not.toContain('unit-test-secret');
  });
});

describe('Months and estimates', () => {
  it('counts months back over a new year', () => {
    expect(monthsBefore('2026-12', 0)).toBe('2026-12');
    expect(monthsBefore('2027-01', 1)).toBe('2026-12');
    expect(monthsBefore('2026-12', 11)).toBe('2026-01');
  });
  it('uses the day in India', () => {
    expect(istDay(new Date('2026-12-31T20:00:00Z'))).toBe('2027-01-01');
  });
  it('expects the newest estimate of each thing, and keeps currencies apart', () => {
    const e = (label: string, amount: number, over = {}) => ({
      kind: 'estimate',
      label,
      currency: 'USD',
      every: 'monthly',
      amountMinor: BigInt(amount),
      ...over,
    });
    const all = [
      e('Server', 1000),
      e('server', 1200),
      e('Domain', 1200, { every: 'yearly' }),
      e('SMS', 9999, { currency: 'INR' }),
      e('Bill', 7777, { kind: 'actual' }),
    ];
    expect(expected(all, 'USD')).toBe(1300);
    expect(expected(all, 'INR')).toBe(9999);
  });
});
