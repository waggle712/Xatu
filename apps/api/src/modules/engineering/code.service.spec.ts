import type { Redis } from 'ioredis';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkState, CodeService, failing } from './code.service.js';

/** The few Redis answers this service needs. */
function memory() {
  const kept = new Map<string, string>();
  const redis = {
    get: (k: string) => Promise.resolve(kept.get(k) ?? null),
    set: (k: string, v: string, ...rest: unknown[]) => {
      if (rest.includes('NX') && kept.has(k)) return Promise.resolve(null);
      kept.set(k, v);
      return Promise.resolve('OK');
    },
  };
  return { kept, service: new CodeService(redis as unknown as Redis) };
}

const page = 'https://github.com/o/r';
const run = (id: number, name: string, conclusion: string | null, branch = 'main') => ({
  id,
  name,
  html_url: `${page}/actions/runs/${id}`,
  head_branch: branch,
  head_sha: 'a'.repeat(40),
  event: 'push',
  status: conclusion ? 'completed' : 'in_progress',
  conclusion,
  run_started_at: '2026-12-26T10:00:00Z',
  created_at: '2026-12-26T10:00:00Z',
  updated_at: '2026-12-26T10:06:00Z',
});
const answers: Record<string, unknown> = {
  '': {
    full_name: 'o/r',
    html_url: page,
    visibility: 'public',
    default_branch: 'main',
    pushed_at: '2026-12-26T10:00:00Z',
  },
  '/branches': [{ name: 'main', commit: { sha: 'a'.repeat(40) }, protected: false }],
  '/pulls': [
    {
      number: 7,
      title: 'A change',
      html_url: 'https://evil.example/',
      state: 'closed',
      draft: false,
      merged_at: '2026-12-26T10:00:00Z',
      user: { login: 'someone' },
      head: { ref: 'feature/x' },
      base: { ref: 'main' },
      updated_at: '2026-12-26T10:00:00Z',
    },
  ],
  '/actions/runs': { workflow_runs: [run(3, 'CI', null), run(2, 'CI', 'failure', 'feature/x')] },
  '/commits': [
    {
      sha: 'a'.repeat(40),
      html_url: `${page}/commit/a`,
      author: null,
      commit: {
        message: 'First line\n\nMore',
        author: { name: 'N', date: '2026-12-26T10:00:00Z' },
      },
    },
  ],
  '/releases': [],
};
const github = (status = 200, headers: Record<string, string> = {}) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation((url) => {
    const path = /\/repos\/[^/]+\/[^/?]+([^?]*)/.exec(String(url))![1]!;
    return Promise.resolve(Response.json(answers[path], { status, headers }));
  });

describe('Reading GitHub', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows what GitHub says and asks again only after a while', async () => {
    const asked = github();
    const { service } = memory();
    const t = Date.parse('2026-12-26T12:00:00Z');
    const v = await service.view(t);
    expect(v).toMatchObject({ connected: true, problem: null, repository: { name: 'o/r' } });
    expect(v.pulls[0]).toMatchObject({ state: 'merged', author: 'someone' });
    // A link to anywhere else than GitHub is not passed on.
    expect(v.pulls[0]!.url).toBe('https://github.com/');
    expect(v.commits[0]).toMatchObject({ message: 'First line', author: 'N' });
    expect(v.runs.map((r) => [r.state, r.minutes])).toEqual([
      ['pending', null],
      ['failure', 6],
    ]);
    expect(asked).toHaveBeenCalledTimes(6);
    await service.view(t + 60_000);
    expect(asked).toHaveBeenCalledTimes(6);
    await service.view(t + 11 * 60_000);
    expect(asked).toHaveBeenCalledTimes(12);
    // Only reading.
    for (const [, init] of asked.mock.calls) expect(init?.method ?? 'GET').toBe('GET');
  });

  it('says why it knows nothing, without making anything up', async () => {
    github(404);
    const v = await memory().service.view();
    expect(v).toMatchObject({ connected: false, fetchedAt: null, repository: null, pulls: [] });
    expect(v.problem).toMatch(/does not show this repository/);
  });

  it('keeps the last answer with its age while GitHub is down, and gives it a rest', async () => {
    const { service } = memory();
    const t = Date.parse('2026-12-26T12:00:00Z');
    github();
    await service.view(t);
    vi.restoreAllMocks();
    const down = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const v = await service.view(t + 3_600_000);
    expect(v.fetchedAt).toBe(new Date(t).toISOString());
    expect(v.problem).toMatch(/could not be reached/);
    expect(v.commits).toHaveLength(1);
    const calls = down.mock.calls.length;
    await service.view(t + 3_601_000);
    expect(down.mock.calls.length).toBe(calls);
  });

  it('names the hourly limit', async () => {
    github(403, { 'x-ratelimit-remaining': '0' });
    expect((await memory().service.view()).problem).toMatch(/no more questions this hour/);
  });

  it('reads a check, and counts only checks that are red now', () => {
    expect(checkState({ status: 'queued', conclusion: null })).toBe('pending');
    expect(checkState({ status: 'completed', conclusion: 'cancelled' })).toBe('none');
    const r = (name: string, branch: string, state: 'success' | 'failure') =>
      ({ name, branch, state }) as Parameters<typeof failing>[0][number];
    expect(
      failing([r('CI', 'main', 'success'), r('CI', 'main', 'failure'), r('CI', 'x', 'failure')]),
    ).toBe(1);
  });
});
