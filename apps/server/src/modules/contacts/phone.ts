import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/**
 * Normalises a phone number to E.164, or returns null when it is not a valid
 * number (CNT-02). Spreadsheets often drop the plus sign, so a number that
 * already carries its country code is accepted without one.
 */
export function normalisePhone(raw: string, defaultCountry: string = 'IN'): string | null {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (cleaned.length < 7) return null;
  const candidates = cleaned.startsWith('+') ? [cleaned] : [cleaned, `+${cleaned}`];
  for (const candidate of candidates) {
    const parsed = parsePhoneNumberFromString(candidate, defaultCountry as CountryCode);
    if (parsed?.isValid()) return parsed.number;
  }
  return null;
}
