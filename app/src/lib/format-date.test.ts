import { formatPublishedOn, formatUpdatedAt } from './format-date';

describe('formatPublishedOn', () => {
  it('formats an ISO date string as a long-form date', () => {
    expect(formatPublishedOn('2026-09-05')).toBe('September 5, 2026');
  });

  it('does not shift the date across a UTC day boundary regardless of local timezone', () => {
    expect(formatPublishedOn('2026-01-01')).toBe('January 1, 2026');
    expect(formatPublishedOn('2026-12-31')).toBe('December 31, 2026');
  });

  // The server once sent hundreds of rows dated "19th September 2028". Intl
  // throws a RangeError for an invalid date, and an error thrown while a list
  // renders takes the whole screen down, so text that is not a date comes back
  // as it was written.
  it('returns text that is not a real date unchanged instead of throwing', () => {
    const notDates = [
      '19th September 2028',
      '1st September 2026',
      '2026-13-01',
      '2026-02-30',
      '2026-9-5',
      '2026-10-01 12:00',
      'not a date',
      '',
    ];
    for (const text of notDates) {
      expect(formatPublishedOn(text)).toBe(text);
    }
  });
});

describe('formatUpdatedAt', () => {
  it('formats a timestamp as a short date', () => {
    expect(formatUpdatedAt('2026-10-11T23:30:00.000Z', 'UTC')).toBe('Oct 11, 2026');
  });

  it('uses the time zone to decide the calendar day', () => {
    expect(formatUpdatedAt('2026-10-11T23:30:00.000Z', 'Pacific/Auckland')).toBe('Oct 12, 2026');
  });
});
