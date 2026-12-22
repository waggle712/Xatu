import { describe, expect, it, vi } from 'vitest';
import { fetchFor } from './client-ip';

const sent = async (xff?: string, init?: RequestInit) => {
  const fetchMock = vi.fn().mockResolvedValue(new Response());
  const req = new Request('https://admin.example/api', {
    headers: xff === undefined ? {} : { 'x-forwarded-for': xff },
  });
  await fetchFor(req, fetchMock)('http://api:3000/admin/auth/session', init);
  return new Headers((fetchMock.mock.calls[0]![1] as RequestInit).headers);
};

describe('fetchFor: the API limits sign-ins per person, not per console', () => {
  it('passes on the address our proxy saw', async () => {
    expect((await sent('203.0.113.7')).get('x-forwarded-for')).toBe('203.0.113.7');
    expect((await sent('2001:db8::1')).get('x-forwarded-for')).toBe('2001:db8::1');
  });

  it('uses only the last address: earlier ones can be made up by the caller', async () => {
    expect((await sent('1.1.1.1, 203.0.113.7')).get('x-forwarded-for')).toBe('203.0.113.7');
  });

  it('sends nothing when there is no usable address', async () => {
    for (const v of [undefined, '', 'unknown', '1.1.1.1, x'])
      expect((await sent(v)).has('x-forwarded-for')).toBe(false);
  });

  it('keeps the other headers and never one already set for the call', async () => {
    const h = await sent('203.0.113.7', {
      headers: { authorization: 'Bearer t', 'x-forwarded-for': '9.9.9.9' },
    });
    expect(h.get('authorization')).toBe('Bearer t');
    expect(h.get('x-forwarded-for')).toBe('203.0.113.7');
  });
});
