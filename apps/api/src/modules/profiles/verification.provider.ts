import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { env } from '../../config/env.js';

export interface VerificationProvider {
  /** Is this PAN real and does it belong to this name? The PAN is never stored or logged. */
  verifyPan(pan: string, name: string): Promise<{ valid: boolean; nameMatches: boolean }>;
  /** Verifies the account (penny drop) and returns the provider's token for payouts. */
  tokenizeBankAccount(
    accountNumber: string,
    ifsc: string,
    name: string,
  ): Promise<{ valid: boolean; token: string | null }>;
}
export const VERIFICATION_PROVIDER = Symbol('VERIFICATION_PROVIDER');

/**
 * No provider chosen yet (prompt 19): accepts any well-formed PAN and account, except the test
 * values below, and makes a stable token. Refused in production (env), never logs input.
 *   PAN AAAAA0000A → not a real PAN; PAN with 'X' as its 5th letter → name doesn't match;
 *   account starting 000 → the penny drop failed.
 */
@Injectable()
export class FakeVerificationProvider implements VerificationProvider {
  async verifyPan(pan: string): Promise<{ valid: boolean; nameMatches: boolean }> {
    if (pan === 'AAAAA0000A') return { valid: false, nameMatches: false };
    return { valid: true, nameMatches: pan[4] !== 'X' };
  }

  async tokenizeBankAccount(
    accountNumber: string,
    ifsc: string,
  ): Promise<{ valid: boolean; token: string | null }> {
    if (accountNumber.startsWith('000')) return { valid: false, token: null };
    const mac = createHmac('sha256', env.JWT_SECRET)
      .update(`ba:${ifsc}:${accountNumber}`)
      .digest('hex');
    return { valid: true, token: `fake_ba_${mac.slice(0, 24)}` };
  }
}
