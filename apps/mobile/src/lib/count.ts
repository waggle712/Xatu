/** A counter as text: "–" until it is known (never a false 0), "50+" when more is still to load. */
export const countOf = (n: number | undefined, more = false): string =>
  n === undefined ? '–' : `${n}${more ? '+' : ''}`;
