import { ApiRequestError, apiRequest, NetworkError, REQUEST_TIMEOUT_MS } from './api';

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
