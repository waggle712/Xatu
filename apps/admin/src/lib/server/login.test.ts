import { describe, expect, it, vi } from 'vitest';
import { finishSignIn, startSignIn } from './login';

const API = 'http://api:3000';
function fakeFetch(routes: Record<string, { status: number; body?: unknown }>) {
  return vi.fn(async (url: string | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(url).replace(API, '')}`;
    const r = routes[key];
    if (!r) throw new Error(`unexpected ${key}`);
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status });
  });
}
const session = { status: 200, body: { accessToken: 'jwt', refreshToken: 'rt' } };

describe('startSignIn', () => {
  it('a new staff member gets the authenticator to set up', async () => {
    const fetch = fakeFetch({
      'POST /auth/session': session,
      'POST /admin/auth/mfa/enroll': {
        status: 201,
        body: { secret: 'ABC', otpauthUri: 'otpauth://x' },
      },
    });
    const r = await startSignIn({ apiBase: API, firebaseIdToken: 'tok', production: true, fetch });
    expect(r).toEqual({
      ok: true,
      step: 'enrol',
      secret: 'ABC',
      otpauthUri: 'otpauth://x',
      pending: { accessToken: 'jwt', refreshToken: 'rt' },
    });
  });

  it('someone already set up goes straight to the code', async () => {
    const fetch = fakeFetch({
      'POST /auth/session': session,
      'POST /admin/auth/mfa/enroll': { status: 409 },
    });
    const r = await startSignIn({ apiBase: API, firebaseIdToken: 'tok', production: true, fetch });
    expect(r).toMatchObject({ ok: true, step: 'code' });
  });

  it('a non-staff user is refused and their app session ended', async () => {
    const fetch = fakeFetch({
      'POST /auth/session': session,
      'POST /admin/auth/mfa/enroll': { status: 403 },
      'POST /auth/logout': { status: 204 },
    });
    const r = await startSignIn({ apiBase: API, firebaseIdToken: 'tok', production: true, fetch });
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(fetch).toHaveBeenCalledWith(`${API}/auth/logout`, expect.anything());
  });

  it('never sends a laptop test token in production', async () => {
    const fetch = fakeFetch({});
    const r = await startSignIn({
      apiBase: API,
      firebaseIdToken: 'dev|+919000000099|123456',
      production: true,
      fetch,
    });
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('finishSignIn', () => {
  it('swaps the code for an admin session and ends the app session', async () => {
    const fetch = fakeFetch({
      'POST /admin/auth/session': {
        status: 201,
        body: { token: 'adm_x', role: 'ops', expiresAt: '2026-12-14T20:00:00Z' },
      },
      'POST /auth/logout': { status: 204 },
    });
    const r = await finishSignIn({
      apiBase: API,
      pending: { accessToken: 'jwt', refreshToken: 'rt' },
      code: '123456',
      fetch,
    });
    expect(r).toEqual({ ok: true, token: 'adm_x', role: 'ops', expiresAt: '2026-12-14T20:00:00Z' });
    const logout = fetch.mock.calls.find((c) => String(c[0]).endsWith('/auth/logout'))!;
    expect(JSON.parse(String(logout[1]!.body))).toEqual({ refreshToken: 'rt' });
  });

  it('passes on a wrong code without ending the app session', async () => {
    const fetch = fakeFetch({
      'POST /admin/auth/session': {
        status: 401,
        body: { error: { code: 'invalid_code', message: "That code didn't work." } },
      },
    });
    const r = await finishSignIn({
      apiBase: API,
      pending: { accessToken: 'jwt', refreshToken: 'rt' },
      code: '000000',
      fetch,
    });
    expect(r).toMatchObject({ ok: false, status: 401, message: "That code didn't work." });
  });
});
