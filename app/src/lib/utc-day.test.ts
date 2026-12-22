import { utcDay } from './utc-day';

describe('utcDay', () => {
  // The first and the last instant of a day are here on purpose: whatever time zone
  // the machine is in, a function that read the local calendar would get one of them wrong.
  it.each([
    ['the first instant of a day', '2026-10-16T00:00:00.000Z', '2026-10-16'],
    ['the last instant of a day', '2026-10-15T23:59:59.999Z', '2026-10-15'],
    ['midday', '2026-10-15T12:00:00.000Z', '2026-10-15'],
    ['a new year', '2027-01-01T00:00:00.000Z', '2027-01-01'],
    ['a leap day', '2028-02-29T09:30:00.000Z', '2028-02-29'],
  ])('names the UTC day of %s', (_name, instant, expected) => {
    expect(utcDay(new Date(instant))).toBe(expected);
  });

  describe('without an argument', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('names the UTC day it is now', () => {
      jest.setSystemTime(new Date('2026-10-15T23:59:00.000Z'));
      expect(utcDay()).toBe('2026-10-15');

      jest.setSystemTime(new Date('2026-10-16T00:01:00.000Z'));
      expect(utcDay()).toBe('2026-10-16');
    });
  });
});
