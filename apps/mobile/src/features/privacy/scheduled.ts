/**
 * The due date of a deletion this phone just requested, shown by the deletion-scheduled
 * screen until OK. Kept in memory (not in the link) so a crafted link can't show a fake notice.
 */
let scheduledDue: string | null = null;

export function setScheduledDeletion(dueAt: string): void {
  scheduledDue = dueAt;
}

export function scheduledDeletion(): string | null {
  return scheduledDue;
}

export function clearScheduledDeletion(): void {
  scheduledDue = null;
}
