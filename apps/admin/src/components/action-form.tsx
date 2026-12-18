'use client';

import { useState, type ReactNode } from 'react';
import { apiPost, newKey } from '@/lib/client/api';

const DEFAULT_MIN_REASON = 8;

/** Validates the reason, builds the body and posts it. Returns a problem to show, or the result. */
export async function runAction<T>(a: {
  path: string;
  reason: string;
  min: number;
  key: string;
  body: (reason: string) => object | string;
}): Promise<{ error: string } | { result: T }> {
  const reason = a.reason.trim();
  if (reason.length < a.min) return { error: `Give a reason of at least ${a.min} characters.` };
  const body = a.body(reason);
  if (typeof body === 'string') return { error: body };
  return { result: await apiPost<T>(a.path, body, a.key) };
}

/**
 * A staff action: extra fields, a required reason (kept in the audit log), the API error if any.
 * One Idempotency-Key per action, reused if the same submission is retried.
 */
export function ActionForm<T>(props: {
  label: string;
  path: string;
  /** Builds the body from the reason; return a string to show as a problem instead. */
  body: (reason: string) => object | string;
  reasonField?: string;
  danger?: boolean;
  /** Shortest reason accepted (the API's own minimum for this action). */
  minReason?: number;
  children?: ReactNode;
  onDone: (result: T) => void;
}) {
  const min = props.minReason ?? DEFAULT_MIN_REASON;
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const out = await runAction<T>({ path: props.path, reason, min, key, body: props.body });
      if ('error' in out) {
        setError(out.error);
        return;
      }
      setKey(newKey());
      setReason('');
      props.onDone(out.result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={submit}>
      {props.children}
      <label>
        Reason (kept in the audit log)
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} required />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className={props.danger ? 'danger' : 'primary'} disabled={busy}>
        {busy ? 'Working…' : props.label}
      </button>
    </form>
  );
}
