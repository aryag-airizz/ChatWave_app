/** Time zones offered in the app. India first: it is the default for ChatWave customers. */
export const TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'India (IST, UTC+5:30)' },
  { value: 'Asia/Dubai', label: 'Gulf (GST, UTC+4)' },
  { value: 'Asia/Riyadh', label: 'Arabia (AST, UTC+3)' },
  { value: 'Asia/Singapore', label: 'Singapore (SGT, UTC+8)' },
  { value: 'Europe/London', label: 'London (GMT/BST)' },
  { value: 'America/New_York', label: 'New York (ET)' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (PT)' },
  { value: 'Australia/Sydney', label: 'Sydney (AET)' },
] as const;
