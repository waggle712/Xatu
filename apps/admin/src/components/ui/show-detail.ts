/** The panel beside a queue. On a narrow screen it sits below the queue instead. */
export const DETAIL_ID = 'detail';

/** On a narrow screen, brings the picked item's panel into view; beside the queue it already is. */
export function showDetail() {
  if (!window.matchMedia('(max-width: 960px)').matches) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document
    .getElementById(DETAIL_ID)
    ?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
}
