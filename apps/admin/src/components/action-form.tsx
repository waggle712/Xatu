'use client';

import { useState, type ReactNode } from 'react';
import { apiPost, newKey } from '@/lib/client/api';

const DEFAULT_MIN_REASON = 8;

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
    if (reason.trim().length < min) {
      setError(`Give a reason of at least ${min} characters.`);
      return;
    }
    const body = props.body(reason.trim());
    if (typeof body === 'string') {
      setError(body);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await apiPost<T>(props.path, body, key);
      setKey(newKey());
      setReason('');
      props.onDone(result);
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
