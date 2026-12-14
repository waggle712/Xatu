import { randomUUID } from 'node:crypto';
import { API_URL } from './config.ts';

/**
 * A JSON response body. Black-box tests read whatever the API sends, like supertest's `body`;
 * the shapes are checked by the assertions, not the type system.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export interface Res<T = Json> {
  status: number;
  body: T;
}

export interface CallOptions {
  token?: string;
  body?: unknown;
  /** Adds an Idempotency-Key (a new one unless a string is given). */
  idem?: boolean | string;
  headers?: Record<string, string>;
  base?: string;
}

/** One HTTP call to the API, the way the app makes it. Never throws on an HTTP error status. */
export async function call<T = Json>(
  method: string,
  path: string,
  opts: CallOptions = {},
): Promise<Res<T>> {
  const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.idem) headers['idempotency-key'] = opts.idem === true ? randomUUID() : opts.idem;
  let body: BodyInit | undefined;
  if (opts.body instanceof Buffer) {
    body = new Uint8Array(opts.body);
  } else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(`${opts.base ?? API_URL}${path}`, { method, headers, body });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // not JSON (web pages)
  }
  return { status: res.status, body: parsed as T };
}

/** Like call(), but throws with the response when the status isn't the expected one. */
export async function expectStatus<T = Json>(
  status: number,
  method: string,
  path: string,
  opts: CallOptions = {},
): Promise<T> {
  const res = await call<T>(method, path, opts);
  if (res.status !== status) {
    throw new Error(
      `${method} ${path}: expected ${status}, got ${res.status} ${JSON.stringify(res.body)}`,
    );
  }
  return res.body;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls until `check` returns a truthy value, or throws after `timeoutMs`. */
export async function waitFor<T>(
  what: string,
  check: () => Promise<T | undefined | null | false>,
  timeoutMs = 30_000,
  everyMs = 500,
): Promise<T> {
  const end = Date.now() + timeoutMs;
  let last: unknown;
  for (;;) {
    try {
      const v = await check();
      if (v) return v;
    } catch (err) {
      last = err;
    }
    if (Date.now() > end) {
      throw new Error(
        `Timed out after ${timeoutMs} ms waiting for ${what}${last ? `: ${String(last)}` : ''}`,
      );
    }
    await sleep(everyMs);
  }
}
