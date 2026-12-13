import { Prisma } from '../../generated/prisma/client.js';
import { DATA_MAP } from './data-map.js';

describe('privacy data map', () => {
  it('classifies every table, so account deletion is decided for each one', () => {
    const models = Object.values(Prisma.ModelName).sort();
    expect(Object.keys(DATA_MAP).sort()).toEqual(models);
    for (const [model, entry] of Object.entries(DATA_MAP)) {
      expect(entry.why.length, model).toBeGreaterThan(5);
    }
  });
});
