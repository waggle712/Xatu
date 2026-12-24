import { describe, expect, it } from 'vitest';
import {
  createSessionRequestSchema,
  otpStartRequestSchema,
  otpVerifyRequestSchema,
  personNameSchema,
} from './auth.ts';
import { deletionRequestSchema } from './privacy.ts';
import { SERVER_FEATURES, flagDefault } from './flags.ts';

describe('WhatsApp login code contracts', () => {
  it('start takes only an Indian mobile number', () => {
    expect(otpStartRequestSchema.parse({ phone: '+919876543210' })).toEqual({
      phone: '+919876543210',
    });
    for (const phone of ['+15551234567', '+915876543210', '9876543210', '+9198765432101']) {
      expect(otpStartRequestSchema.safeParse({ phone }).success, phone).toBe(false);
    }
  });

  it('start keeps ta or en and drops any other language (the server then uses Tamil)', () => {
    expect(otpStartRequestSchema.parse({ phone: '+919876543210', language: 'en' }).language).toBe(
      'en',
    );
    expect(
      otpStartRequestSchema.parse({ phone: '+919876543210', language: 'fr' }).language,
    ).toBeUndefined();
  });

  it('verify takes a challenge id and exactly 6 digits', () => {
    const challengeId = '0196f0a0-0000-7000-8000-000000000001';
    expect(otpVerifyRequestSchema.safeParse({ challengeId, code: '012345' }).success).toBe(true);
    for (const code of ['12345', '1234567', '12345a', ' 123456']) {
      expect(otpVerifyRequestSchema.safeParse({ challengeId, code }).success, code).toBe(false);
    }
    expect(otpVerifyRequestSchema.safeParse({ challengeId: 'x', code: '123456' }).success).toBe(
      false,
    );
  });

  it('whatsapp_otp is a feature flag that starts off', () => {
    expect(SERVER_FEATURES).toContain('whatsapp_otp');
    expect(flagDefault('whatsapp_otp')).toBe(false);
  });
});

describe('signing in and confirming deletion take exactly one credential', () => {
  const firebaseIdToken = 'firebase-id-token-from-the-sms-sign-in';
  const phoneProof = 'Zm9vYmFyYmF6cXV4cXV1eGNvcmdlZ3JhdWx0Z2FycGx5';

  it('a session takes a Firebase token or a WhatsApp phone proof', () => {
    expect(createSessionRequestSchema.safeParse({ firebaseIdToken }).success).toBe(true);
    expect(createSessionRequestSchema.safeParse({ phoneProof, language: 'ta' }).success).toBe(true);
  });

  it('a session refuses both at once, and neither', () => {
    expect(createSessionRequestSchema.safeParse({ firebaseIdToken, phoneProof }).success).toBe(
      false,
    );
    expect(createSessionRequestSchema.safeParse({ language: 'en' }).success).toBe(false);
  });

  it('a phone proof is 20 to 200 characters', () => {
    expect(createSessionRequestSchema.safeParse({ phoneProof: 'x'.repeat(19) }).success).toBe(
      false,
    );
    expect(createSessionRequestSchema.safeParse({ phoneProof: 'x'.repeat(201) }).success).toBe(
      false,
    );
    expect(deletionRequestSchema.safeParse({ phoneProof: 'x'.repeat(19) }).success).toBe(false);
  });

  it('a deletion takes a Firebase token or a phone proof, exactly one', () => {
    expect(deletionRequestSchema.safeParse({ firebaseIdToken }).success).toBe(true);
    expect(deletionRequestSchema.safeParse({ phoneProof }).success).toBe(true);
    expect(deletionRequestSchema.safeParse({ firebaseIdToken, phoneProof }).success).toBe(false);
    expect(deletionRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe("a person's name", () => {
  it.each([
    'Meena',
    'S. Meena',
    'K. R. Vijay',
    "D'Souza",
    'Anne-Marie',
    'Comal',
    'மீனா',
    'எஸ். மீனா',
    'ക്\u200dഷമ', // a joiner after a virama belongs to the spelling
  ])('takes %s as it is', (name) => expect(personNameSchema.parse(` ${name} `)).toBe(name));

  it.each([
    ['S.Meena', 'S. Meena'],
    ['K.R.Vijay', 'K. R. Vijay'],
    ['Smt.Lakshmi', 'Smt. Lakshmi'],
    ['S.Income', 'S. Income'],
    ['எஸ்.மீனா', 'எஸ். மீனா'],
    ['Mee\u200dna', 'Meena'],
    // Unknown endings and lookalike letters: nothing glued to a dot is ever stored.
    ['meena.clothing', 'meena. clothing'],
    ['meena.\u0441om', 'meena. \u0441om'], // Cyrillic "c"
  ])('tidies %s', (typed, kept) => {
    expect(personNameSchema.parse(typed)).toBe(kept);
    expect(personNameSchema.parse(kept)).toBe(kept);
  });

  it.each([
    'M',
    'x'.repeat(61),
    '9876543210',
    'Meena 98765 43210',
    'Meena ௯௮௭௬௫',
    'Meena ９８７６５',
    '@meena_clay',
    'meena@upi',
    'meenaclay.com',
    'Call meena.shop',
    'clay-co.in',
    't.me',
    'wa.me',
    'wa.me/91',
    'ab.co.in',
    'meená.com',
    'meena\u0301.com',
    'meena\u200d.com',
    'meena\u0301\u200d.com',
    'meena.c\u200dom',
    'Meena\nR',
    'Meena \u202Eevil',
    '...',
  ])('refuses %j', (name) => expect(personNameSchema.safeParse(name).success).toBe(false));
});
