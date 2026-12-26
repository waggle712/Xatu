import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CheckState, CodeView } from '@xatu/shared';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { REDIS } from '../../redis/redis.module.js';

const KEY = `eng:github:v1:${env.GITHUB_REPO}`;
const API = 'https://api.github.com';
/** Six questions each time: without a key GitHub answers 60 an hour. */
const FRESH_MS = (env.GITHUB_TOKEN ? 2 : 10) * 60_000;
/** After a failure GitHub gets a rest. */
const REST_SECONDS = 90;
const KEEP_SECONDS = 7 * 86_400;

const person = z.object({ login: z.string() }).nullish();
const repoShape = z.object({
  full_name: z.string(),
  html_url: z.string(),
  visibility: z.string().default('public'),
  default_branch: z.string(),
  pushed_at: z.string().nullable(),
});
const branchShape = z.array(
  z.object({ name: z.string(), commit: z.object({ sha: z.string() }), protected: z.boolean() }),
);
const pullShape = z.array(
  z.object({
    number: z.number(),
    title: z.string(),
    html_url: z.string(),
    state: z.string(),
    draft: z.boolean().default(false),
    merged_at: z.string().nullable(),
    user: person,
    head: z.object({ ref: z.string() }),
    base: z.object({ ref: z.string() }),
    requested_reviewers: z.array(z.unknown()).default([]),
    updated_at: z.string(),
  }),
);
const runShape = z.object({
  workflow_runs: z.array(
    z.object({
      id: z.number(),
      name: z.string().nullish(),
      html_url: z.string(),
      head_branch: z.string().nullable(),
      head_sha: z.string(),
      event: z.string(),
      status: z.string().nullable(),
      conclusion: z.string().nullable(),
      run_started_at: z.string().nullish(),
      created_at: z.string(),
      updated_at: z.string(),
    }),
  ),
});
const commitShape = z.array(
  z.object({
    sha: z.string(),
    html_url: z.string(),
    author: person,
    commit: z.object({
      message: z.string(),
      author: z.object({ name: z.string(), date: z.string() }).nullable(),
    }),
  }),
);
const releaseShape = z.array(
  z.object({
    name: z.string().nullable(),
    tag_name: z.string(),
    html_url: z.string(),
    published_at: z.string().nullable(),
  }),
);

export const checkState = (r: { status: string | null; conclusion: string | null }): CheckState => {
  if (r.status !== 'completed') return 'pending';
  if (r.conclusion === 'success') return 'success';
  return ['failure', 'timed_out', 'startup_failure'].includes(r.conclusion ?? '')
    ? 'failure'
    : 'none';
};
/** Checks whose newest run failed: an old red run that was repaired is not a problem any more. */
export function failing(runs: CodeView['runs']): number {
  const seen = new Set<string>();
  let n = 0;
  for (const r of runs) {
    const key = `${r.name}|${r.branch}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (r.state === 'failure') n += 1;
  }
  return n;
}
class Refused extends Error {}

const EMPTY: CodeView = {
  connected: false,
  withKey: !!env.GITHUB_TOKEN,
  problem: null,
  fetchedAt: null,
  repository: null,
  branches: [],
  pulls: [],
  runs: [],
  commits: [],
  releases: [],
};

/** Reads GitHub and never writes to it. An older answer is shown, with its age, when it is down. */
@Injectable()
export class CodeService {
  private readonly logger = new Logger(CodeService.name);
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async view(now = Date.now()): Promise<CodeView> {
    const stored = await this.redis.get(KEY).catch(() => null);
    const old = stored ? (JSON.parse(stored) as CodeView) : null;
    if (old?.fetchedAt && now - Date.parse(old.fetchedAt) < FRESH_MS) return old;
    const problem = await this.redis.get(`${KEY}:problem`).catch(() => null);
    if (problem) return { ...(old ?? EMPTY), problem };
    // Several open consoles ask once; the others get the older answer meanwhile.
    if (old && !(await this.redis.set(`${KEY}:asking`, '1', 'EX', 30, 'NX').catch(() => 'OK')))
      return old;
    try {
      const fresh = await this.ask(now);
      await this.redis.set(KEY, JSON.stringify(fresh), 'EX', KEEP_SECONDS).catch(() => null);
      return fresh;
    } catch (e) {
      const why =
        e instanceof Refused ? e.message : 'GitHub could not be reached. It is tried again soon.';
      this.logger.warn(`GitHub: ${(e as Error).message}`);
      await this.redis.set(`${KEY}:problem`, why, 'EX', REST_SECONDS).catch(() => null);
      return { ...(old ?? EMPTY), problem: why };
    }
  }

  private async ask(now: number): Promise<CodeView> {
    const [repo, branches, pulls, runs, commits, releases] = await Promise.all([
      this.get('', repoShape),
      this.get('/branches?per_page=100', branchShape),
      this.get('/pulls?state=all&sort=updated&direction=desc&per_page=30', pullShape),
      this.get('/actions/runs?per_page=40', runShape),
      this.get('/commits?per_page=20', commitShape),
      this.get('/releases?per_page=10', releaseShape),
    ]);
    return {
      connected: true,
      withKey: !!env.GITHUB_TOKEN,
      problem: null,
      fetchedAt: new Date(now).toISOString(),
      repository: {
        name: repo.full_name,
        url: safe(repo.html_url),
        visibility: repo.visibility,
        defaultBranch: repo.default_branch,
        pushedAt: repo.pushed_at,
      },
      branches: branches.map((b) => ({
        name: b.name,
        commit: b.commit.sha,
        protected: b.protected,
      })),
      pulls: pulls.map((p) => ({
        number: p.number,
        title: p.title,
        url: safe(p.html_url),
        state: p.merged_at ? 'merged' : p.state === 'open' ? 'open' : 'closed',
        draft: p.draft,
        author: p.user?.login ?? null,
        from: p.head.ref,
        into: p.base.ref,
        reviewersAsked: p.requested_reviewers.length,
        updatedAt: p.updated_at,
      })),
      runs: runs.workflow_runs.map((r) => {
        const state = checkState(r);
        const start = r.run_started_at ?? r.created_at;
        return {
          id: r.id,
          name: r.name ?? 'Check',
          url: safe(r.html_url),
          branch: r.head_branch,
          commit: r.head_sha,
          event: r.event,
          state,
          startedAt: start,
          minutes:
            state === 'pending'
              ? null
              : Math.max(0, Math.round((Date.parse(r.updated_at) - Date.parse(start)) / 60_000)),
        };
      }),
      commits: commits.map((c) => ({
        sha: c.sha,
        message: c.commit.message.split('\n')[0]!.slice(0, 200),
        author: c.author?.login ?? c.commit.author?.name ?? null,
        url: safe(c.html_url),
        at: c.commit.author?.date ?? '',
      })),
      releases: releases.map((r) => ({
        name: r.name || r.tag_name,
        url: safe(r.html_url),
        at: r.published_at,
      })),
    };
  }

  private async get<T extends z.ZodType>(path: string, shape: T): Promise<z.output<T>> {
    const r = await fetch(`${API}/repos/${env.GITHUB_REPO}${path}`, {
      signal: AbortSignal.timeout(10_000),
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'console',
        ...(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
      },
    });
    if (!r.ok) {
      const spent = r.headers.get('x-ratelimit-remaining') === '0';
      throw new Refused(
        spent
          ? 'GitHub answers no more questions this hour. A read-only key allows more.'
          : r.status === 401
            ? 'GitHub does not accept the key any more. Make a new read-only one.'
            : r.status === 404 || r.status === 403
              ? 'GitHub does not show this repository. If it is private, a read-only key is needed.'
              : `GitHub answered with ${r.status}. It is tried again soon.`,
      );
    }
    return shape.parse(await r.json());
  }
}

/** Only GitHub's own pages become links in the console. */
const safe = (url: string) => (url.startsWith('https://github.com/') ? url : 'https://github.com/');
