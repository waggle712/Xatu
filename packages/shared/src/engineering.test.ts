import { describe, expect, it } from 'vitest';
import {
  assetInputSchema,
  BUG_MOVES,
  BUG_STATUSES,
  bugChangeSchema,
  bugMoves,
  type BugStatus,
  bugMoveSchema,
  engLinkSchema,
  incidentChangeSchema,
  perMonth,
  type Signature,
  standing,
  whyNotSign,
} from './engineering.ts';
import { type Access, holds, mayPeople, type Permission } from './people.ts';

const person = (employeeId: string | null, ...permissions: Permission[]) =>
  ({
    role: null,
    employeeId,
    leads: false,
    grants: permissions.map((permission) => ({ permission, departmentId: null })),
  }) as unknown as Access;
const as = (a: Access, userId: string) => ({ ...a, userId });
const COMMIT = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);

describe('who sees engineering', () => {
  it('opens the pages to everyone who does something there', () => {
    expect(holds(person('e1', 'eng.qa.sign'), 'eng.view')).toBe(true);
    expect(mayPeople(person('e1', 'eng.qa.sign'), 'GET /admin/people/eng/bugs')).toBe(true);
    expect(holds(person('e1', 'tasks.manage' as Permission), 'eng.view')).toBe(false);
  });
  it('keeps costs apart, both ways', () => {
    expect(holds(person('e1', 'eng.view', 'eng.release.approve'), 'eng.costs.view')).toBe(false);
    expect(holds(person('e1', 'eng.costs.view'), 'eng.view')).toBe(false);
    expect(holds(person('e1', 'eng.costs.manage'), 'eng.costs.view')).toBe(true);
    expect(holds(person('e1', 'eng.costs.view'), 'eng.costs.manage')).toBe(false);
  });
});

describe('a bug', () => {
  const bug = (status: BugStatus) => ({ status, assigneeId: 'fixer', qaId: 'tester' });

  it('can always go on, and only to known states', () => {
    for (const s of BUG_STATUSES) {
      expect(Object.keys(BUG_MOVES[s]).length, s).toBeGreaterThan(0);
      for (const to of Object.keys(BUG_MOVES[s])) expect(BUG_STATUSES).toContain(to);
    }
  });
  it('is fixed by the fixer and checked by someone else', () => {
    const fixer = person('fixer', 'eng.view', 'eng.qa.sign', 'eng.bugs.manage');
    expect(bugMoves(fixer, bug('in_progress'))).toContain('fixed');
    // Even with every permission the fixer does not check their own fix.
    expect(bugMoves(fixer, bug('testing'))).toEqual([]);
    expect(bugMoves(fixer, bug('verified'))).toEqual(['closed']);
    expect(bugMoves(person('tester', 'eng.view'), bug('testing'))).toEqual([
      'verified',
      'rejected',
    ]);
    expect(bugMoves(person('other', 'eng.view'), bug('testing'))).toEqual([]);
  });
  it('comes back to the fixer when the check fails', () => {
    expect(BUG_MOVES.testing.rejected).toBe('qa');
    expect(bugMoves(person('fixer', 'eng.view'), bug('rejected'))).toEqual(['in_progress']);
  });
  it('is never given to nobody, and never checked by its fixer', () => {
    const lead = person('lead', 'eng.bugs.manage');
    expect(bugMoves(lead, { status: 'triaged', assigneeId: null, qaId: null })).toEqual([
      'not_a_bug',
    ]);
    const id = '0190a000-0000-7000-8000-000000000001';
    const change = { severity: 'p1', assigneeId: id, qaId: id, taskId: null, releaseId: null };
    expect(bugChangeSchema.safeParse({ ...change, reason: 'Give it out' }).success).toBe(false);
  });
  it('needs words for a result', () => {
    expect(bugMoveSchema.safeParse({ to: 'verified', note: null }).success).toBe(false);
    expect(bugMoveSchema.safeParse({ to: 'verified', note: 'Tried twice, fine' }).success).toBe(
      true,
    );
    expect(bugMoveSchema.safeParse({ to: 'testing', note: null }).success).toBe(true);
  });
});

describe('a release', () => {
  const sig = (
    kind: Signature['kind'],
    byId: string,
    approve = true,
    commit = COMMIT,
    revision = 1,
  ): Signature => ({ kind, byId, approve, commit, revision });
  const release = (...signatures: Signature[]) => ({
    status: 'candidate' as const,
    commit: COMMIT,
    revision: 1,
    signatures,
  });
  const cto = as(person('c', 'eng.release.approve'), 'cto');
  const owner = as({ ...person('o'), role: 'super_admin' } as Access, 'owner');

  it('needs QA and the Tech Lead before the last signature', () => {
    expect(whyNotSign(cto, 'cto', release())).toMatch(/first/);
    expect(whyNotSign(cto, 'cto', release(sig('qa', 'q')))).toMatch(/first/);
    expect(whyNotSign(cto, 'cto', release(sig('qa', 'q'), sig('tech', 't', false)))).toMatch(
      /first/,
    );
    expect(whyNotSign(cto, 'cto', release(sig('qa', 'q'), sig('tech', 't')))).toBeNull();
  });
  it('needs three different people, also when one of them may do everything', () => {
    expect(whyNotSign(owner, 'qa', release())).toBeNull();
    expect(whyNotSign(owner, 'tech', release(sig('qa', 'owner')))).toMatch(/Someone else/);
    expect(whyNotSign(owner, 'cto', release(sig('qa', 'owner'), sig('tech', 't')))).toMatch(
      /Someone else/,
    );
  });
  it('forgets signatures for another commit, and takes the newest', () => {
    const all = [sig('qa', 'q', true, OTHER), sig('tech', 't', false), sig('tech', 't', true)];
    const now = standing(all, release());
    expect(now.qa).toBeUndefined();
    expect(now.tech?.approve).toBe(true);
    expect(whyNotSign(cto, 'cto', release(...all))).toMatch(/first/);
  });
  it('forgets signatures for an earlier text of the same commit', () => {
    const all = [sig('qa', 'q'), sig('tech', 't'), sig('qa', 'q', true, COMMIT, 2)];
    const changed = { ...release(...all), revision: 2 };
    expect(Object.keys(standing(all, changed))).toEqual(['qa']);
    expect(whyNotSign(cto, 'cto', changed)).toMatch(/first/);
  });
  it('can only be signed while it waits, and with the permission', () => {
    expect(whyNotSign(cto, 'qa', release())).toMatch(/permission/);
    expect(whyNotSign(owner, 'qa', { ...release(), status: 'approved' })).toMatch(/ready to check/);
    expect(whyNotSign(owner, 'qa', { ...release(), commit: null })).toMatch(/ready to check/);
  });
});

describe('what is written down', () => {
  const asset = {
    kind: 'service',
    name: 'Phone codes',
    provider: null,
    purpose: null,
    environment: 'shared',
    status: 'active',
    verifiedOn: null,
    ownerId: null,
    renewsOn: null,
    autoRenew: null,
    url: null,
    secretRef: 'AWS Secrets Manager, xatu/staging/app',
    details: null,
    reason: 'First entry of the list',
  };
  const ok = (over: object) => assetInputSchema.safeParse({ ...asset, ...over }).success;

  it('takes the place of a key, never the key', () => {
    expect(ok({})).toBe(true);
    // Put together here, so the repository's own secret scan does not stop on it.
    expect(ok({ details: ['AKIA', 'ABCDEFGHIJKLMNOP'].join('') })).toBe(false);
    expect(ok({ secretRef: `postgresql://xatu:${'longpassword'}@db/xatu` })).toBe(false);
  });
  it('takes only plain https addresses', () => {
    expect(ok({ url: 'https://console.aws.amazon.com/ec2?x=1' })).toBe(true);
    for (const url of [
      'javascript:alert(1)',
      'http://example.com',
      'https://me:secret@example.com/',
      'https://example.com/a b',
      'https:\\\\example.com',
    ])
      expect(ok({ url }), url).toBe(false);
  });
  it('links to one thing, in the shape GitHub uses', () => {
    const id = '0190a000-0000-7000-8000-000000000001';
    const link = (over: object) =>
      engLinkSchema.safeParse({ bugId: id, kind: 'pull_request', ref: '41', ...over }).success;
    expect(link({})).toBe(true);
    expect(link({ taskId: id })).toBe(false);
    expect(link({ bugId: null })).toBe(false);
    expect(link({ ref: '#41' })).toBe(false);
    expect(link({ kind: 'commit', ref: COMMIT })).toBe(true);
    expect(link({ kind: 'commit', ref: 'abc123' })).toBe(false);
    expect(link({ kind: 'branch', ref: 'feature/VAR-BUG-0001-x' })).toBe(true);
    expect(link({ kind: 'branch', ref: '../../evil' })).toBe(false);
  });
  it('ends an incident only with what fixed it', () => {
    const base = {
      status: 'investigating',
      severity: 'sev2',
      ownerId: null,
      deploymentId: null,
      cause: null,
      resolution: null,
      postmortem: null,
      note: 'Looking at the logs',
    };
    const fits = (over: object) => incidentChangeSchema.safeParse({ ...base, ...over }).success;
    expect(fits({})).toBe(true);
    expect(fits({ status: 'resolved' })).toBe(false);
    expect(fits({ status: 'resolved', resolution: 'Restarted it' })).toBe(true);
    expect(fits({ status: 'postmortem', resolution: 'Restarted it' })).toBe(false);
  });
  it('spreads a yearly bill and leaves out a single one', () => {
    expect(perMonth({ every: 'yearly', amountMinor: 120_000 })).toBe(10_000);
    expect(perMonth({ every: 'monthly', amountMinor: 500 })).toBe(500);
    expect(perMonth({ every: 'once', amountMinor: 500 })).toBe(0);
  });
});
