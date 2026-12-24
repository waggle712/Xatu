/** Indian mobile numbers: 10 digits starting 6-9. Returns E.164 (+91...) or null. */
export function toIndianE164(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(local) ? `+91${local}` : null;
}

/**
 * What the +91 number field keeps while typing or pasting: at most the 10 local digits. A country
 * code or a leading 0 that came with a pasted or auto-filled number is dropped.
 */
export function localDigits(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '');
  const hasCode = input.trim().startsWith('+91') || digits.length >= 12;
  return (hasCode && digits.startsWith('91') ? digits.slice(2) : digits).slice(0, 10);
}

/** "+919876543210" -> "+91 98765 43210" */
export function formatIndianPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

export function isOtpCode(input: string): boolean {
  return /^\d{6}$/.test(input);
}
