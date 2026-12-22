import { readFileSync } from 'node:fs';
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

  it('the wipe touches every table that is deleted or anonymised', () => {
    const wipe = readFileSync(new URL('./privacy.service.ts', import.meta.url), 'utf8');
    // Removed by a cascade or by raw SQL rather than a model call.
    const indirect = new Set(['NotificationDelivery', 'PaymentWebhookEvent']);
    const untouched = Object.entries(DATA_MAP)
      .filter(
        ([model, e]) => (e.action === 'delete' || e.action === 'anonymise') && !indirect.has(model),
      )
      .map(([model]) => model)
      .filter((model) => !wipe.includes(`${model[0]!.toLowerCase()}${model.slice(1)}.`));
    expect(untouched).toEqual([]);
  });
});
