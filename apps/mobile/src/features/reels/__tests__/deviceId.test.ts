import { reelFeedQuerySchema } from '@xatu/shared';
import { useSession } from '../../../store/session';
import type * as DeviceIdModule from '../deviceId';
import { getDeviceId } from '../deviceId';

const mockStore = new Map<string, string>();
jest.mock('../../../lib/secure', () => ({
  readSecure: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  writeSecure: jest.fn(async (k: string, v: string | null) => {
    if (v === null) mockStore.delete(k);
    else mockStore.set(k, v);
  }),
}));
let mockUuids = 0;
jest.mock('expo-crypto', () => ({
  randomUUID: () => `00000000-0000-4000-8000-${String(++mockUuids).padStart(12, '0')}`,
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
    // From the platform's secure random source, not Math.random.
    expect(a).toMatch(/^00000000-0000-4000-8000-\d{12}$/);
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

  it('makes a new id after sign-out, so two accounts on one phone are not linked', async () => {
    const before = await getDeviceId();
    await useSession.getState().signOut();
    expect(mockStore.has('deviceId')).toBe(false);
    const after = await getDeviceId();
    expect(after).not.toBe(before);
  });
});
