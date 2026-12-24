'use client';

import { type ReactNode, useId, useState } from 'react';
import { apiPost, newKey } from '@/lib/client/api';
import { Button, Notice } from './ui/primitives';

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
  danger?: boolean | undefined;
  /** Shortest reason accepted (the API's own minimum); 0 when nothing has to be explained. */
  minReason?: number | undefined;
  reasonLabel?: string | undefined;
  reasonHint?: string | undefined;
  /** Ready sentences to start from; a person still reads and edits them. */
  reasonIdeas?: readonly string[] | undefined;
  children?: ReactNode;
  onDone: (result: T) => void;
  onCancel?: (() => void) | undefined;
}) {
  const min = props.minReason ?? DEFAULT_MIN_REASON;
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = useId();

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
      {min > 0 && (
        <div className="field">
          <label htmlFor={id}>{props.reasonLabel ?? 'Reason'}</label>
          {props.reasonIdeas && (
            <select
              className="input"
              aria-label="Start from a ready message"
              value=""
              onChange={(e) => setReason(e.target.value)}
            >
              <option value="">Start from a ready message</option>
              {props.reasonIdeas.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
          <textarea
            id={id}
            className="input"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-describedby={`${id}-hint`}
            required
          />
          <span className="hint" id={`${id}-hint`}>
            {props.reasonHint ?? 'Kept in the audit log.'} At least {min} characters.
          </span>
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <div className="modal-actions">
        {props.onCancel && (
          <Button variant="quiet" onClick={props.onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant={props.danger ? 'danger-solid' : 'primary'} busy={busy}>
          {busy ? 'Working…' : props.label}
        </Button>
      </div>
    </form>
  );
}
