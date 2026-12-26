import { Injectable, Logger } from '@nestjs/common';
import type { AssetKind, assetInputSchema, AssetView, EngSetupView } from '@xatu/shared';
import { connect } from 'node:tls';
import type { z } from 'zod';
import { env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Person } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { NoticesService } from '../people/notices.service.js';
import { HERE } from './releases.service.js';
import {
  checkPeople,
  conflict,
  dayDate,
  isoDay,
  isoDayOr,
  lock,
  missing,
  named,
  userOf,
} from './shared.js';

const LOOK_MS = 8000;
const DAY_MS = 86_400_000;
/** Days before a renewal on which its owner hears about it. */
const REMIND_DAYS = [30, 7, 1, 0];
type Row = Prisma.EngAssetGetPayload<{ include: { owner: typeof named } }>;

/**
 * Only our own web addresses, so nobody can make the server look around in private networks or
 * at other people's sites.
 */
export const ownAddress = (a: { kind: string; name: string }): string | null => {
  const host = a.name.trim().toLowerCase();
  const fits = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host);
  const ours = host === env.OWN_DOMAIN || host.endsWith(`.${env.OWN_DOMAIN}`);
  return (a.kind === 'domain' || a.kind === 'subdomain') && fits && ours ? host : null;
};

export interface Look {
  ok: boolean;
  note: string;
  certificateUntil: Date | null;
}

/** What the business runs on: written by people, and for our web addresses also looked at. */
@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly staff: StaffService,
  ) {}

  async list(): Promise<AssetView[]> {
    const found = await this.prisma.engAsset.findMany({
      where: { removedAt: null },
      include: { owner: named },
      orderBy: [{ kind: 'asc' }, { name: 'asc' }],
      take: 500,
    });
    return found.map(view);
  }

  create(by: Person, input: z.output<typeof assetInputSchema>) {
    return this.save(by, null, input);
  }
  update(by: Person, id: string, input: z.output<typeof assetInputSchema>) {
    return this.save(by, id, input);
  }

  private save(by: Person, id: string | null, input: z.output<typeof assetInputSchema>) {
    if (input.verifiedOn && dayDate(input.verifiedOn).getTime() > Date.now() + DAY_MS / 2)
      throw conflict('in_future', 'It can’t have been checked in the future.');
    return this.notices.change(by.userId, async (tx) => {
      const { reason, verifiedOn, renewsOn, ...rest } = input;
      await checkPeople(tx, [rest.ownerId]);
      const data = {
        ...rest,
        verifiedOn: verifiedOn ? dayDate(verifiedOn) : null,
        renewsOn: renewsOn ? dayDate(renewsOn) : null,
      };
      if (id) await lock(tx, id);
      const before = id ? await tx.engAsset.findFirst({ where: { id, removedAt: null } }) : null;
      if (id && !before) throw missing('entry');
      // A look at another address says nothing about this one.
      const moved = before && (before.name !== data.name || before.kind !== data.kind);
      const after = before
        ? await tx.engAsset.update({
            where: { id: before.id },
            data: {
              ...data,
              ...(moved
                ? { checkedAt: null, checkOk: null, checkNote: null, certificateUntil: null }
                : {}),
            },
          })
        : await tx.engAsset.create({ data: { ...data, createdById: by.userId } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: before ? 'eng_asset.changed' : 'eng_asset.added',
        targetType: 'eng_asset',
        targetId: after.id,
        before,
        after,
        reason,
      });
      return { id: after.id };
    });
  }

  remove(by: Person, id: string, reason: string) {
    return this.notices.change(by.userId, async (tx) => {
      await lock(tx, id);
      const before = await tx.engAsset.findFirst({ where: { id, removedAt: null } });
      if (!before) throw missing('entry');
      await tx.engAsset.update({ where: { id }, data: { removedAt: new Date() } });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_asset.removed',
        targetType: 'eng_asset',
        targetId: id,
        before,
        after: null,
        reason,
      });
      return { id };
    });
  }

  // ───────────── Looking at our addresses ─────────────

  async check(id: string): Promise<{ ok: boolean; note: string }> {
    const a = await this.prisma.engAsset.findFirst({ where: { id, removedAt: null } });
    if (!a) throw missing('entry');
    const host = ownAddress(a);
    if (!host)
      throw conflict('not_ours', `Only addresses of ${env.OWN_DOMAIN} can be looked at from here.`);
    const { ok, note } = await this.lookAt(a.id, host);
    await this.notices.change(null, async () => undefined);
    return { ok, note };
  }

  private async lookAt(id: string, host: string): Promise<Look> {
    const found = await this.look(host);
    await this.prisma.engAsset.update({
      where: { id },
      data: {
        checkedAt: new Date(),
        checkOk: found.ok,
        checkNote: found.note,
        certificateUntil: found.certificateUntil,
      },
    });
    return found;
  }

  /** Does it answer over HTTPS, and how long does its certificate last? Changes nothing there. */
  async look(host: string): Promise<Look> {
    let certificateUntil: Date | null = null;
    try {
      certificateUntil = await certificate(host);
      const r = await fetch(`https://${host}/`, {
        redirect: 'manual',
        signal: AbortSignal.timeout(LOOK_MS),
        headers: { 'user-agent': 'varor-console-check' },
      });
      await r.body?.cancel();
      const left = certificateUntil
        ? Math.floor((certificateUntil.getTime() - Date.now()) / DAY_MS)
        : null;
      if (left !== null && left < 7)
        return { ok: false, note: `Its certificate ends in ${left} days`, certificateUntil };
      // "Sign in first" or "nothing here" is still an answer; only 5xx means it is broken.
      return { ok: r.status < 500, note: `It answered with ${r.status}`, certificateUntil };
    } catch (e) {
      const code = (e as { cause?: { code?: string }; code?: string }).cause?.code;
      return {
        ok: false,
        note: `It did not answer (${code ?? (e as { code?: string }).code ?? 'too slow'})`,
        certificateUntil,
      };
    }
  }

  /** Every day: look at our addresses, and remind people of renewals. */
  async daily(now = new Date()): Promise<void> {
    const all = await this.prisma.engAsset.findMany({
      where: { removedAt: null, status: 'active' },
    });
    for (const a of all) {
      const host = ownAddress(a);
      if (!host) continue;
      const { ok, note } = await this.lookAt(a.id, host);
      if (!ok && a.checkOk !== false)
        await this.tellKeepers(a, `${a.name} has a problem`, `${note}.`);
      if (!ok) this.logger.warn(`${a.name}: ${note}`);
    }
    const today = dayDate(istDay(now)).getTime();
    for (const a of all) {
      const days = a.renewsOn ? Math.round((a.renewsOn.getTime() - today) / DAY_MS) : null;
      if (days === null || !REMIND_DAYS.includes(days)) continue;
      const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
      await this.tellKeepers(
        a,
        `${a.name} ${a.autoRenew ? 'renews itself' : 'has to be renewed'} ${when}`,
        a.autoRenew ? 'Check that the payment method still works.' : null,
      );
    }
  }

  private tellKeepers(a: { ownerId: string | null }, title: string, body: string | null) {
    return this.notices.change(null, async (tx, tell) =>
      tell(
        [
          await userOf(tx, a.ownerId),
          ...(await this.notices.deciders(tx, 'eng.inventory.manage', null)),
        ],
        { kind: 'engineering', title, body, href: '/engineering/infrastructure' },
      ),
    );
  }

  /** What this server has set up. Yes or no and never the value, not even a part of it. */
  setup(): EngSetupView {
    const item = (key: string, set: boolean, note: string) => ({ key, set, note });
    return {
      environment: HERE,
      commit: env.GIT_SHA || null,
      groups: [
        {
          name: 'Sign-in',
          about: 'Phone codes and staff sign-in',
          items: [
            item('FIREBASE_SERVICE_ACCOUNT', !!env.FIREBASE_SERVICE_ACCOUNT, 'Checks app sign-ins'),
            item('OTP_CODE_SECRET', !!env.OTP_CODE_SECRET, 'Protects phone codes'),
            item('STAFF_MFA_KEY', !!env.STAFF_MFA_KEY, 'Protects staff authenticators'),
            item(
              'WHATSAPP_ACCESS_TOKEN',
              !!env.WHATSAPP_ACCESS_TOKEN,
              `Phone codes on WhatsApp. Provider: ${env.WHATSAPP_PROVIDER}`,
            ),
          ],
        },
        {
          name: 'Payments',
          about: 'Test mode only. Live keys are refused until launch is signed off',
          items: [
            item('RAZORPAY_KEY_ID', !!env.RAZORPAY_KEY_ID, 'Razorpay test key'),
            item('RAZORPAY_KEY_SECRET', !!env.RAZORPAY_KEY_SECRET, 'Razorpay test secret'),
            item('RAZORPAY_WEBHOOK_SECRET', !!env.RAZORPAY_WEBHOOK_SECRET, 'Proves its messages'),
            item('PICKUP_CODE_SECRET', !!env.PICKUP_CODE_SECRET, 'Protects pickup codes'),
          ],
        },
        {
          name: 'Photos and videos',
          about: `Kept in: ${env.MEDIA_STORAGE === 'r2' ? 'Cloudflare R2' : 'files on this computer'}`,
          items: [
            item('R2_ACCESS_KEY_ID', !!env.R2_ACCESS_KEY_ID, 'Cloudflare R2'),
            item('R2_SECRET_ACCESS_KEY', !!env.R2_SECRET_ACCESS_KEY, 'Cloudflare R2'),
          ],
        },
        {
          name: 'Watching and messages',
          about: 'Errors, numbers and phone notifications',
          items: [
            item('SENTRY_DSN', !!env.SENTRY_DSN, 'Error reports'),
            item('POSTHOG_API_KEY', !!env.POSTHOG_API_KEY, 'Usage numbers'),
            item('EXPO_ACCESS_TOKEN', !!env.EXPO_ACCESS_TOKEN, 'Phone notifications'),
          ],
        },
        {
          name: 'GitHub',
          about: `Reads ${env.GITHUB_REPO}. Works without a key while the repository is public`,
          items: [
            item('GITHUB_TOKEN', !!env.GITHUB_TOKEN, 'Read-only, for more questions an hour'),
          ],
        },
      ],
    };
  }
}

export const istDay = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);

const certificate = (host: string) =>
  new Promise<Date | null>((done, fail) => {
    const s = connect({ host, port: 443, servername: host, timeout: LOOK_MS }, () => {
      const until = s.getPeerCertificate().valid_to;
      s.end();
      done(until ? new Date(until) : null);
    });
    s.on('timeout', () => s.destroy(new Error('too slow')));
    s.on('error', fail);
  });

const view = (a: Row): AssetView => ({
  id: a.id,
  kind: a.kind as AssetKind,
  name: a.name,
  provider: a.provider,
  purpose: a.purpose,
  environment: a.environment as AssetView['environment'],
  status: a.status as AssetView['status'],
  verifiedOn: isoDayOr(a.verifiedOn),
  owner: a.owner,
  renewsOn: a.renewsOn && isoDay(a.renewsOn),
  autoRenew: a.autoRenew,
  url: a.url,
  secretRef: a.secretRef,
  details: a.details,
  check: a.checkedAt && {
    at: a.checkedAt.toISOString(),
    ok: !!a.checkOk,
    note: a.checkNote ?? '',
    certificateUntil: a.certificateUntil?.toISOString() ?? null,
  },
  mayCheck: ownAddress(a) !== null,
});
