'use client';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** What the API says when a role may not use a route. */
export const NO_ACCESS = "You don't have access to this.";

function signedOut(): never {
  window.location.assign('/login?expired=1');
  throw new ApiError(401, 'signed_out', 'Your session ended. Sign in again.');
}

async function parse<T>(res: Response): Promise<T> {
  if (res.status === 401) signedOut();
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as
    (T & { error?: { code?: string; message?: string } }) | null;
  if (!res.ok) {
    const said = body?.error?.message;
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'error',
      // A mistyped or cut-off link reaches the API as an id it can't read.
      said && /uuid is expected/i.test(said)
        ? 'This link is not complete. Open the page from its list instead.'
        : (said ?? (res.status === 403 ? NO_ACCESS : 'Something went wrong.')),
    );
  }
  return body as T;
}

/** GET /api/admin/<path>. `background` (auto-refresh) never extends the idle timer. */
export async function apiGet<T>(path: string, opts: { background?: boolean } = {}): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, {
    headers: opts.background ? { 'X-Admin-Background': '1' } : {},
    cache: 'no-store',
  });
  return parse<T>(res);
}

/** POST with the Idempotency-Key the caller keeps for this one action (reused on retry). */
export async function apiPost<T>(path: string, body: unknown, idempotencyKey: string): Promise<T> {
  const res = await fetch(`/api/admin/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(body),
  });
  return parse<T>(res);
}

export const newKey = () => crypto.randomUUID();

export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const when = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';
