import { describe, expect, it } from 'vitest';
import { createCustomRequestSchema, sendQuoteSchema } from './customs.ts';
import { createUploadSchema } from './media.ts';

const base = {
  categoryId: '0190a0b0-0000-7000-8000-000000000001',
  budgetMinPaise: 50_000,
  budgetMaxPaise: 1_00_000,
  neededBy: '2027-01-14',
  lat: 10.8,
  lng: 78.7,
};

describe('custom requests', () => {
  it('needs words or a voice note', () => {
    expect(createCustomRequestSchema.safeParse(base).success).toBe(false);
    expect(createCustomRequestSchema.safeParse({ ...base, text: 'Short' }).success).toBe(false);
    expect(
      createCustomRequestSchema.safeParse({ ...base, text: 'A Pongal pot with our names' }).success,
    ).toBe(true);
    expect(
      createCustomRequestSchema.safeParse({
        ...base,
        voiceNoteId: '0190a0b0-0000-7000-8000-000000000002',
      }).success,
    ).toBe(true);
  });

  it('refuses a budget range upside down or under ₹100', () => {
    const t = { ...base, text: 'A Pongal pot with our names' };
    expect(
      createCustomRequestSchema.safeParse({
        ...t,
        budgetMinPaise: 2_000_00,
        budgetMaxPaise: 1_000_00,
      }).success,
    ).toBe(false);
    expect(
      createCustomRequestSchema.safeParse({ ...t, budgetMinPaise: 0, budgetMaxPaise: 50_00 })
        .success,
    ).toBe(false);
  });

  it('quotes need a price and a date', () => {
    expect(sendQuoteSchema.safeParse({ pricePaise: 75_000, readyBy: '2027-01-10' }).success).toBe(
      true,
    );
    expect(sendQuoteSchema.safeParse({ pricePaise: 50, readyBy: '2027-01-10' }).success).toBe(
      false,
    );
  });

  it('voice notes are audio, photos are images', () => {
    const ok = (purpose: string, contentType: string, byteSize = 1000) =>
      createUploadSchema.safeParse({ purpose, contentType, byteSize }).success;
    expect(ok('request_voice_note', 'audio/mp4')).toBe(true);
    expect(ok('request_voice_note', 'image/jpeg')).toBe(false);
    expect(ok('product_photo', 'audio/mp4')).toBe(false);
    expect(ok('request_voice_note', 'audio/mp4', 4 * 1024 * 1024)).toBe(false);
  });
});
