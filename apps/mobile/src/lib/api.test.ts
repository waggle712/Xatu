import { useSession } from '../store/session';
import { ApiRequestError, apiRequest, NetworkError, REQUEST_TIMEOUT_MS } from './api';

const mockSaved = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockSaved.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockSaved.set(k, v),
  deleteItemAsync: async (k: string) => void mockSaved.delete(k),
}));
let mockIds = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}`,
}));

const answer = (status: number, body: string) => ({
  ok: status < 400,
  status,
  text: async () => body,
  json: async () => JSON.parse(body) as unknown,
});
const get = () => apiRequest('/feed', { auth: false });
const realFetch = global.fetch;

describe('apiRequest', () => {
  afterEach(() => {
    global.fetch = realFetch;
    jest.useRealTimers();
  });

  it('gives up on a connection that never answers', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(
      (_url, init) =>
        new Promise((_ok, fail) => {
          init!.signal!.addEventListener('abort', () => fail(new Error('Aborted')));
        }),
    ) as unknown as typeof fetch;
    const result = get().catch((e: unknown) => e);
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    expect(await result).toBeInstanceOf(NetworkError);
  });

  it('treats an answer cut off half way as a network problem, not as empty', async () => {
    global.fetch = jest.fn(async () => answer(200, '{"items":[')) as unknown as typeof fetch;
    await expect(get()).rejects.toBeInstanceOf(NetworkError);
  });

  it('lets a guest read a public page that says more to its owner', async () => {
    useSession.setState({ status: 'signedOut', accessToken: null });
    const calls = jest.fn(async (_url: string, _init: { headers: Record<string, string> }) =>
      answer(200, '{"items":[]}'),
    );
    global.fetch = calls as unknown as typeof fetch;
    await expect(apiRequest('/reels/feed', { auth: 'optional' })).resolves.toEqual({ items: [] });
    expect(calls.mock.calls[0]![1].headers.Authorization).toBeUndefined();
    useSession.setState({
      status: 'signedIn',
      accessToken: 'a1',
      accessTokenExpiresAt: Date.now() + 600_000,
    });
    await apiRequest('/reels/feed', { auth: 'optional' });
    expect(calls.mock.calls[1]![1].headers.Authorization).toBe('Bearer a1');
    useSession.setState({ status: 'signedOut', accessToken: null, accessTokenExpiresAt: 0 });
  });

  it('accepts an empty good answer, and keeps the server error code', async () => {
    global.fetch = jest.fn(async () => answer(200, '')) as unknown as typeof fetch;
    await expect(get()).resolves.toBeNull();
    global.fetch = jest.fn(async () =>
      answer(409, '{"error":{"code":"out_of_stock","message":"Sold out"}}'),
    ) as unknown as typeof fetch;
    const err = await get().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({ status: 409, code: 'out_of_stock' });
  });
});

describe('Renewing the login', () => {
  const renewed = JSON.stringify({
    accessToken: 'a2',
    accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
    refreshToken: 'r2',
    user: { id: 'u1', language: 'en' },
  });
  const calls = () =>
    (global.fetch as jest.Mock).mock.calls
      .filter(([url]) => String(url).endsWith('/auth/refresh'))
      .map(([, init]) => ({
        key: (init as { headers: Record<string, string> }).headers['X-Login-Key'],
        token: (JSON.parse((init as { body: string }).body) as { refreshToken: string })
          .refreshToken,
      }));

  beforeEach(() => {
    mockSaved.clear();
    mockSaved.set('xatu.refreshToken', 'r1');
    useSession.setState({ status: 'signedIn', accessToken: null, accessTokenExpiresAt: 0 });
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('asks again with the same token and the same secret when the answer was lost', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(new Error('connection lost'))
      .mockResolvedValueOnce(answer(200, renewed))
      .mockResolvedValue(answer(200, '{}')) as unknown as typeof fetch;
    await expect(apiRequest('/me')).rejects.toBeInstanceOf(NetworkError);
    // Still signed in: a bad connection is not a sign-out.
    expect(useSession.getState().status).toBe('signedIn');
    await apiRequest('/me');
    const [first, second] = calls();
    expect(first).toEqual({ key: expect.stringMatching(/^[0-9a-f-]{36}$/), token: 'r1' });
    expect(second).toEqual(first);
    expect(mockSaved.get('xatu.refreshToken')).toBe('r2');
  });

  it('forgets the secret at sign-out', async () => {
    global.fetch = jest.fn(async () => answer(200, renewed)) as unknown as typeof fetch;
    await apiRequest('/me');
    expect(mockSaved.has('xatu.loginKey')).toBe(true);
    await useSession.getState().signOut();
    expect(mockSaved.has('xatu.loginKey')).toBe(false);
  });
});
