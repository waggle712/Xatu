'use client';

const EVENT = 'varor-live';
const AGAIN_MS = 30_000;

/**
 * Keeps one connection open that says "something changed" (never what). Pages then read their
 * own data again, with the usual permission checks. Returns how to stop it.
 */
export function startLive(): () => void {
  let source: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let soon: ReturnType<typeof setTimeout> | undefined;
  let missed = false;

  const tell = () => {
    if (document.visibilityState !== 'visible') {
      missed = true;
      return;
    }
    missed = false;
    clearTimeout(soon);
    // A few changes in a row are one refresh, and not every console asks in the same moment.
    soon = setTimeout(() => window.dispatchEvent(new Event(EVENT)), 250 + Math.random() * 500);
  };
  const open = () => {
    source = new EventSource('/api/admin/people/stream');
    source.onmessage = tell;
    source.onerror = () => {
      // The browser reconnects by itself after a dropped line, but not after an error answer.
      if (source?.readyState === EventSource.CLOSED) retry = setTimeout(open, AGAIN_MS);
    };
  };
  const shown = () => missed && tell();
  open();
  document.addEventListener('visibilitychange', shown);
  return () => {
    source?.close();
    clearTimeout(retry);
    clearTimeout(soon);
    document.removeEventListener('visibilitychange', shown);
  };
}

export function onLive(run: () => void): () => void {
  window.addEventListener(EVENT, run);
  return () => window.removeEventListener(EVENT, run);
}
