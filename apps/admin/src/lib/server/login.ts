type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface PendingSignIn {
  accessToken: string;
  refreshToken: string;
}

type Failure = { ok: false; status: number; message: string };

async function message(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}

const post = (fetch: Fetch, url: string, body: unknown, token?: string) =>
  fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body ?? {}),
  });

/** Ends the app session the phone sign-in created; the console only keeps its admin session. */
async function endAppSession(fetch: Fetch, apiBase: string, p: PendingSignIn): Promise<void> {
  await post(
    fetch,
    `${apiBase}/auth/logout`,
    { refreshToken: p.refreshToken },
    p.accessToken,
  ).catch(() => undefined);
}

/**
 * Step 1: the phone sign-in (Firebase ID token) becomes an app session, then either the
 * authenticator to set up (first time) or a request for the code.
 */
export async function startSignIn(input: {
  apiBase: string;
  firebaseIdToken: string;
  production: boolean;
  fetch: Fetch;
}): Promise<
  | Failure
  | { ok: true; step: 'enrol'; secret: string; otpauthUri: string; pending: PendingSignIn }
  | { ok: true; step: 'code'; pending: PendingSignIn }
> {
  // Laptop test tokens never leave a production console (the API refuses them too).
  if (input.production && input.firebaseIdToken.startsWith('dev|')) {
    return { ok: false, status: 400, message: 'Sign in with your phone.' };
  }
  const s = await post(input.fetch, `${input.apiBase}/auth/session`, {
    firebaseIdToken: input.firebaseIdToken,
    language: 'en',
  });
  if (!s.ok) return { ok: false, status: s.status, message: await message(s, 'Sign-in failed.') };
  const { accessToken, refreshToken } = (await s.json()) as PendingSignIn;
  const pending = { accessToken, refreshToken };

  const e = await post(input.fetch, `${input.apiBase}/admin/auth/mfa/enroll`, {}, accessToken);
  if (e.status === 201 || e.status === 200) {
    const body = (await e.json()) as { secret: string; otpauthUri: string };
    return { ok: true, step: 'enrol', secret: body.secret, otpauthUri: body.otpauthUri, pending };
  }
  if (e.status === 409) return { ok: true, step: 'code', pending };
  await endAppSession(input.fetch, input.apiBase, pending);
  return {
    ok: false,
    status: e.status === 403 ? 403 : e.status,
    message:
      e.status === 403
        ? 'This phone number is not on the staff list.'
        : await message(e, 'Sign-in failed.'),
  };
}

/** Step 2: the authenticator code becomes an admin session; the app session is ended. */
export async function finishSignIn(input: {
  apiBase: string;
  pending: PendingSignIn;
  code: string;
  fetch: Fetch;
}): Promise<Failure | { ok: true; token: string; role: string | null; expiresAt: string }> {
  const r = await post(
    input.fetch,
    `${input.apiBase}/admin/auth/session`,
    { code: input.code },
    input.pending.accessToken,
  );
  if (!r.ok) {
    return { ok: false, status: r.status, message: await message(r, "That code didn't work.") };
  }
  const body = (await r.json()) as {
    token: string;
    role: string | null;
    expiresAt: string;
  };
  await endAppSession(input.fetch, input.apiBase, input.pending);
  return { ok: true, token: body.token, role: body.role, expiresAt: body.expiresAt };
}
