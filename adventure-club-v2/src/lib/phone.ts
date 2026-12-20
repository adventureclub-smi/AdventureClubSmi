// Phone numbers: spaces, dashes, dots and brackets are dropped; what's left
// must be 10–15 digits with an optional leading +. Stops an email address or
// other text ending up in the phone field (it happened once at sign-up).
export function cleanPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[\s\-().]/g, "");
  return /^\+?\d{10,15}$/.test(cleaned) ? cleaned : null;
}

export const PHONE_ERROR = "Please enter a valid phone number (10 digits, e.g. 9876543210).";
