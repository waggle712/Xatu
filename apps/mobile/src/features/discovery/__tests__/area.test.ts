import { fileStorage } from '../../../lib/queryClient';
import type * as Area from '../area';
import { AREAS, chooseArea, useChosenArea } from '../area';

jest.mock('../../../lib/queryClient', () => {
  const kept = new Map<string, string>();
  return {
    fileStorage: {
      getItem: async (k: string) => kept.get(k) ?? null,
      setItem: async (k: string, v: string) => void kept.set(k, v),
      removeItem: async (k: string) => void kept.delete(k),
    },
  };
});

/** The app starting again on the same phone. */
const restart = async () => {
  let fresh!: typeof Area;
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- a second copy, as after a restart
    fresh = require('../area');
  });
  return fresh;
};

describe('an area picked by hand', () => {
  it('is kept on the phone until it is taken away', async () => {
    await chooseArea('thanjavur');
    expect(useChosenArea.getState().area).toBe('thanjavur');
    expect(await fileStorage.getItem('chosen-area')).toBe('thanjavur');
    await chooseArea(null);
    expect(useChosenArea.getState().area).toBeNull();
    expect(await fileStorage.getItem('chosen-area')).toBeNull();
  });

  it('ignores something saved that is no longer an area', async () => {
    await fileStorage.setItem('chosen-area', 'atlantis');
    const { loadArea, useChosenArea: chosen } = await restart();
    await loadArea();
    expect(chosen.getState().area).toBeNull();
  });

  it('are all in Tamil Nadu, rounded like any other place that is sent', () => {
    for (const a of AREAS) {
      expect(a.lat).toBe(Math.round(a.lat * 100) / 100);
      expect(a.lng).toBe(Math.round(a.lng * 100) / 100);
      expect(a.lat).toBeGreaterThan(8);
      expect(a.lat).toBeLessThan(14);
      expect(a.lng).toBeGreaterThan(76);
      expect(a.lng).toBeLessThan(81);
    }
  });
});
