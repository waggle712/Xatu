/** "2027-01-14" as a short local date ("14 Jan"). */
export function shortDate(ymd: string, language: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

/** A moment as its short local date in India ("26 Dec"). */
export function dayText(iso: string, language: string): string {
  return new Date(iso).toLocaleDateString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}
