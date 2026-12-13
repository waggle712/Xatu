import {
  base32Decode,
  base32Encode,
  newTotpSecret,
  otpauthUri,
  totpAt,
  verifyTotp,
} from './totp.js';

// RFC 6238 appendix B, SHA-1, secret "12345678901234567890", last 6 of the 8-digit values.
const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('totp', () => {
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('matches the RFC 6238 vector at %i', (seconds, code) => {
    expect(totpAt(RFC_SECRET, Math.floor(seconds / 30))).toBe(code);
  });

  it('accepts the current step and one step either side, and reports which step matched', () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 1000 / 30);
    for (const d of [-1, 0, 1]) {
      expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + d), now)).toBe(step + d);
    }
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + 2), now)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step - 2), now)).toBeNull();
  });

  it('refuses a step at or before the last one used (no replay)', () => {
    const now = 1_234_567_890_000;
    const step = Math.floor(now / 1000 / 30);
    const code = totpAt(RFC_SECRET, step);
    expect(verifyTotp(RFC_SECRET, code, now, step)).toBeNull();
    expect(verifyTotp(RFC_SECRET, totpAt(RFC_SECRET, step + 1), now, step)).toBe(step + 1);
  });

  it.each(['', '12345', '1234567', 'abcdef', ' 287082'])('rejects malformed code %j', (code) => {
    expect(verifyTotp(RFC_SECRET, code, 59_000)).toBeNull();
  });

  it('round-trips base32 and builds an otpauth link without the secret in the label', () => {
    const secret = newTotpSecret();
    expect(secret).toHaveLength(20);
    expect(base32Decode(base32Encode(secret)).equals(secret)).toBe(true);
    expect(base32Encode(RFC_SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const uri = otpauthUri(secret, 'Varor Admin', '+919000000099');
    expect(uri).toMatch(/^otpauth:\/\/totp\/Varor%20Admin:%2B919000000099\?secret=[A-Z2-7]+&/);
    expect(uri).toContain('issuer=Varor%20Admin');
    expect(uri).toContain('digits=6');
    expect(uri).toContain('period=30');
  });
});
