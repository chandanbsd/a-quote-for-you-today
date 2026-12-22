/**
 * The UTC calendar day of an instant, as `YYYY-MM-DD` (now, when none is given).
 * It is the day the API means by "today": the server reads its own clock in UTC,
 * so the quote changes at 00:00 UTC wherever the reader is.
 */
export function utcDay(now: Date = new Date()): string {
  // toISOString() always writes UTC, as `2026-10-16T00:01:00.000Z`; the date is its first ten characters.
  return now.toISOString().slice(0, 10);
}
