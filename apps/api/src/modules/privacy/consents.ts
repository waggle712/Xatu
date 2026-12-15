import { HttpStatus } from '@nestjs/common';
import {
  type ConsentDecision,
  type ConsentPurpose,
  type ConsentState,
  consentPurposeSchema,
  consentVersion,
  REQUIRED_CONSENTS,
} from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import type { Prisma } from '../../generated/prisma/client.js';

type Db = Prisma.TransactionClient;

/**
 * Consent records (prompt 21). Each grant is a row with the version of the text shown; a
 * withdrawal stamps `withdrawn_at` on the latest grant. The latest row per purpose is the
 * current state, and older rows stay as history (and survive account deletion as proof).
 */
async function latestPerPurpose(db: Db, userId: string) {
  const rows = await db.consentRecord.findMany({
    where: { userId },
    orderBy: { grantedAt: 'desc' },
  });
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) if (!latest.has(r.purpose)) latest.set(r.purpose, r);
  return latest;
}

export async function consentStates(db: Db, userId: string): Promise<ConsentState[]> {
  const latest = await latestPerPurpose(db, userId);
  return consentPurposeSchema.options.map((purpose) => {
    const row = latest.get(purpose);
    const granted = !!row && row.withdrawnAt === null;
    return {
      purpose,
      granted,
      version: row?.version ?? null,
      decidedAt: row ? (row.withdrawnAt ?? row.grantedAt).toISOString() : null,
      needsAction:
        REQUIRED_CONSENTS.includes(purpose) &&
        !(granted && row!.version === consentVersion(purpose)),
    };
  });
}

/** True when the current terms and privacy policy are accepted. */
export async function hasRequiredConsents(db: Db, userId: string): Promise<boolean> {
  const states = await consentStates(db, userId);
  return states.every((s) => !s.needsAction);
}

export async function assertRequiredConsents(db: Db, userId: string): Promise<void> {
  if (!(await hasRequiredConsents(db, userId))) {
    throw new AppError(
      'consent_required',
      'Please accept the updated terms and privacy policy first.',
      HttpStatus.FORBIDDEN,
    );
  }
}

/** True when an optional purpose (e.g. marketing_push) is granted right now. */
export async function allows(db: Db, userId: string, purpose: ConsentPurpose): Promise<boolean> {
  const row = (await latestPerPurpose(db, userId)).get(purpose);
  return !!row && row.withdrawnAt === null;
}

/**
 * Records decisions taken on screen. Versions must be the current ones (nobody agrees to a
 * text they were not shown). Required purposes can only be granted here; withdrawing them
 * means deleting the account.
 */
export async function recordDecisions(
  db: Db,
  userId: string,
  decisions: ConsentDecision[],
): Promise<void> {
  for (const d of decisions) {
    if (d.version !== consentVersion(d.purpose)) {
      throw new AppError(
        'consent_version_outdated',
        'This text was updated. Please read the new version.',
        HttpStatus.CONFLICT,
      );
    }
    if (!d.granted && REQUIRED_CONSENTS.includes(d.purpose)) {
      throw new AppError(
        'consent_required_purpose',
        'The terms and privacy policy are needed to use the app. To stop, delete your account.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }
  const latest = await latestPerPurpose(db, userId);
  const now = new Date();
  for (const d of decisions) {
    const row = latest.get(d.purpose);
    const active = row && row.withdrawnAt === null ? row : undefined;
    if (d.granted) {
      if (active?.version === d.version) continue;
      // A grant of a newer version closes the old one, so there is one active row at a time.
      if (active)
        await db.consentRecord.update({ where: { id: active.id }, data: { withdrawnAt: now } });
      await db.consentRecord.create({
        data: { userId, purpose: d.purpose, version: d.version, grantedAt: now },
      });
    } else if (active) {
      await db.consentRecord.update({ where: { id: active.id }, data: { withdrawnAt: now } });
    }
  }
}
