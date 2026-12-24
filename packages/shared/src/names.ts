/**
 * The name to greet someone by. Tamil names often start with an initial ("S. Meena",
 * "K.R. Anand", "எஸ். மீனா"), so the first word alone would greet them as "S.".
 */
export function givenName(name: string | null | undefined): string | null {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const isInitial = (w: string) => w.includes('.') || [...w].length === 1;
  return words.find((w) => !isInitial(w)) ?? words[0] ?? null;
}
