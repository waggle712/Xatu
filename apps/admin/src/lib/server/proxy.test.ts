import { describe, expect, it } from 'vitest';
import { buildProxyRequest } from './proxy';

const base = {
  apiBase: 'http://api.internal:3000',
  host: 'console.varor.in',
  token: 'adm_abc',
  search: '',
  body: undefined as string | undefined,
};
const h = (o: Record<string, string> = {}) => new Headers(o);

describe('buildProxyRequest', () => {
  it('forwards a staff GET with the session as a Bearer token', () => {
    const r = buildProxyRequest({
      ...base,
      method: 'GET',
      path: ['admin', 'users'],
      search: '?q=98',
      headers: h(),
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.url).toBe('http://api.internal:3000/admin/users?q=98');
    expect(new Headers(r.init.headers).get('authorization')).toBe('Bearer adm_abc');
  });

  it('only forwards the background flag, idempotency key and content type', () => {
    const r = buildProxyRequest({
      ...base,
      method: 'POST',
      path: ['admin', 'sellers', 'x', 'suspend'],
      body: '{}',
      headers: h({
        origin: 'https://console.varor.in',
        'idempotency-key': 'k-12345678',
        'x-admin-background': '1',
        'content-type': 'application/json',
        cookie: 'varor_admin=adm_abc',
        authorization: 'Bearer something-else',
      }),
    });
    if (!r.ok) throw new Error(r.error);
    const out = new Headers(r.init.headers);
    expect(out.get('idempotency-key')).toBe('k-12345678');
    expect(out.get('x-admin-background')).toBe('1');
    expect(out.get('cookie')).toBeNull();
    expect(out.get('authorization')).toBe('Bearer adm_abc');
  });

  it.each([
    [['users']],
    [['me']],
    [['admin', '..', 'auth', 'session']],
    [['admin', 'auth', 'session']],
    [['admin', 'auth', 'mfa', 'enroll']],
    [['admin', 'users%2F..']],
  ])('refuses paths outside the staff API: %j', (path) => {
    const r = buildProxyRequest({ ...base, method: 'GET', path, headers: h() });
    expect(r).toMatchObject({ ok: false, status: 404 });
  });

  it('refuses a change from another site, or without an Origin', () => {
    for (const origin of ['https://evil.example', undefined]) {
      const r = buildProxyRequest({
        ...base,
        method: 'POST',
        path: ['admin', 'products', 'x', 'moderate'],
        headers: h(origin ? { origin } : {}),
      });
      expect(r).toMatchObject({ ok: false, status: 403 });
    }
  });

  it('refuses without a session', () => {
    const r = buildProxyRequest({
      ...base,
      token: undefined,
      method: 'GET',
      path: ['admin', 'me'],
      headers: h(),
    });
    expect(r).toMatchObject({ ok: false, status: 401 });
  });
});
