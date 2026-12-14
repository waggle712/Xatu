import { describe, expect, it } from 'vitest';
import { call, expectStatus } from '../lib/http.ts';
import { totp } from '../lib/totp.ts';
import { person, sql, staff } from '../lib/world.ts';
import { inject } from 'vitest';

const decide = (token: string, sellerId: string, body: object) =>
  call('POST', `/admin/kyc/${sellerId}/decide`, { token, idem: true, body });

/** A shop submitted for review with its KYC sent, not yet approved. */
async function waitingShop() {
  const owner = await person();
  const handle = `kyc_${Date.now().toString(36)}`;
  const shop = await expectStatus(201, 'POST', '/sellers', {
    token: owner.token,
    body: { businessName: 'KYC Maker', handle, categoryId: inject('categoryId') },
  });
  await expectStatus(200, 'PATCH', `/sellers/${shop.id}`, {
    token: owner.token,
    body: {
      storyEn: 'Potter.',
      storyTa: 'குயவர்.',
      areaName: 'Woraiyur',
      city: 'Trichy',
      pincode: '620003',
      location: { lat: 10.82, lng: 78.68 },
      pickupAddressLine: '12, Kumaran Street',
      pickupLandmark: 'Temple tank',
      openingHours: { mon: [{ open: '09:00', close: '18:00' }] },
      pickupAvailable: true,
    },
  });
  await expectStatus(200, 'POST', `/sellers/${shop.id}/submit`, { token: owner.token });
  await expectStatus(200, 'PUT', '/seller/kyc', {
    token: owner.token,
    body: {
      legalName: 'Meena K',
      pan: 'ABCDE1234F',
      bankAccountNumber: '123456789012',
      ifsc: 'SBIN0001234',
    },
  });
  return { owner, sellerId: shop.id as string, handle };
}

describe('09 Admin KYC change is MFA-gated and audited', () => {
  it('only a console session (phone + authenticator code) with the right role can decide KYC', async () => {
    const { owner, sellerId, handle } = await waitingShop();
    const body = { decision: 'approve', note: 'PAN and bank match' };

    // The maker's own app token, and an ops person's app token without the authenticator step.
    expect((await decide(owner.token, sellerId, body)).status).toBe(401);
    expect((await decide(staff().ops.token, sellerId, body)).status).toBe(401);
    // A console session needs a correct, unused authenticator code.
    const wrong = await call('POST', '/admin/auth/session', {
      token: staff().ops.token,
      body: { code: totp(staff().ops.totpSecret, Date.now(), 10) },
    });
    expect(wrong.status).toBe(401);
    // Support has a console session but not the role.
    expect((await decide(staff().support.console, sellerId, body)).status).toBe(403);
    // Nothing changed yet.
    expect((await call('GET', `/shops/${handle}`)).status).toBe(404);

    const ok = await decide(staff().ops.console, sellerId, body);
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('approved');
    expect((await expectStatus(200, 'GET', `/shops/${handle}`)).verified).toBe(true);

    // Audited with who, before, after and the reason; never the PAN or bank number.
    const audit = await expectStatus(200, 'GET', `/admin/audit?targetId=${sellerId}`, {
      token: staff().admin.console,
    });
    const text = JSON.stringify(audit);
    expect(text).toContain('kyc.approve');
    expect(text).toContain('seller.approve');
    expect(text).toContain('PAN and bank match');
    expect(text).not.toContain('ABCDE1234F');
    expect(text).not.toContain('123456789012');
    const rows = await sql<{ action: string; admin_id: string; before: unknown; after: unknown }>(
      `SELECT action, admin_id, before, after FROM admin_audit_logs WHERE target_id = $1 ORDER BY created_at`,
      [sellerId],
    );
    expect(rows.map((r) => r.action)).toEqual(['kyc.approve', 'seller.approve']);
    for (const r of rows) {
      expect(r.admin_id).toBe(staff().ops.userId);
      expect(r.before).not.toBeNull();
      expect(r.after).not.toBeNull();
    }
  });

  it('a console session ends at logout; the old token no longer works', async () => {
    const who = await person();
    // A fresh admin console session for an existing staff member: sign in again and log out.
    const code = totp(staff().admin.totpSecret, Date.now(), 1);
    const s = await call('POST', '/admin/auth/session', {
      token: staff().admin.token,
      body: { code },
    });
    expect(s.status).toBe(201);
    await expectStatus(200, 'GET', '/admin/me', { token: s.body.token });
    const out = await call('POST', '/admin/auth/logout', { token: s.body.token });
    expect([200, 201, 204]).toContain(out.status);
    expect((await call('GET', '/admin/me', { token: s.body.token })).status).toBe(401);
    expect(who.userId).toBeTruthy();
  });
});
