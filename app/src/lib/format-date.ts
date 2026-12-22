const formatter = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function formatPublishedOn(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  // Text that is not a real date comes back as it was written. Intl throws a
  // RangeError for an invalid Date, and an error thrown while a list renders
  // takes the whole screen down (the server once sent "19th September 2028").
  // The round trip also catches a day that does not exist, such as 2026-02-30,
  // which some JavaScript engines roll over to March 2 instead of rejecting.
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
    return isoDate;
  }
  return formatter.format(date);
}

/**
 * Formats an instant as a short date such as "Oct 11, 2026". Uses the device's
 * time zone unless one is given (so tests are deterministic).
 */
export function formatUpdatedAt(isoTimestamp: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(new Date(isoTimestamp));
}
