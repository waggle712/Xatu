import { reelFeedQuerySchema } from '@xatu/shared';
import type * as DeviceIdModule from '../deviceId';

const mockStore = new Map<string, string>();
jest.mock('../../../lib/secure', () => ({
  readSecure: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  writeSecure: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
}));

/** A fresh copy of the module each time, as after an app restart. */
function fresh() {
  let mod: typeof DeviceIdModule | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof DeviceIdModule>('../deviceId');
  });
  return mod!.getDeviceId;
}

beforeEach(() => mockStore.clear());

describe('getDeviceId', () => {
  it('makes one random id, keeps it, and it fits the API limits', async () => {
    const getDeviceId = fresh();
    const [a, b] = await Promise.all([getDeviceId(), getDeviceId()]);
    expect(a).toBe(b);
    expect(reelFeedQuerySchema.safeParse({ deviceId: a }).success).toBe(true);
    expect(mockStore.get('deviceId')).toBe(a);
  });

  it('reuses the saved id after a restart', async () => {
    mockStore.set('deviceId', 'saved-device-id');
    const getDeviceId = fresh();
    expect(await getDeviceId()).toBe('saved-device-id');
  });

  it('replaces a saved id that does not fit', async () => {
    mockStore.set('deviceId', 'short');
    const getDeviceId = fresh();
    const id = await getDeviceId();
    expect(id).not.toBe('short');
    expect(id.length).toBeGreaterThanOrEqual(8);
  });
});
