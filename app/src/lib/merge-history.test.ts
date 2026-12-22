import type { HistoryItem, HistoryPage } from '@/types/quote';

import { mergeNewestPage, reachesLoadedItems, type HistoryList } from './merge-history';

// One quote a day, so a quote is named by its day: quote('09-05') was published on 2026-09-05.
function quote(day: string, text = `Quote of ${day}`): HistoryItem {
  return { id: Number(day.replace('-', '')), text, author: null, image_url: null, published_on: `2026-${day}` };
}

function list(days: string[], nextCursor: string | null): HistoryList<HistoryItem> {
  return { items: days.map((day) => quote(day)), nextCursor };
}

function page(days: string[], nextCursor: string | null): HistoryPage {
  return { items: days.map((day) => quote(day)), next_cursor: nextCursor };
}

const days = (result: HistoryList<HistoryItem>) => result.items.map((item) => item.published_on.slice(5));

describe('mergeNewestPage', () => {
  const cases: {
    name: string;
    loaded: HistoryList<HistoryItem>;
    newest: HistoryPage;
    days: string[];
    nextCursor: string | null;
  }[] = [
    {
      name: 'puts the quotes published since in front of the ones already loaded',
      loaded: list(['09-05', '09-04', '09-03'], null),
      newest: page(['09-07', '09-06', '09-05'], '2026-09-05'),
      days: ['09-07', '09-06', '09-05', '09-04', '09-03'],
      nextCursor: null,
    },
    {
      name: 'leaves the list as it was when nothing is new',
      loaded: list(['09-05', '09-04'], '2026-09-04'),
      newest: page(['09-05', '09-04'], '2026-09-04'),
      days: ['09-05', '09-04'],
      nextCursor: '2026-09-04',
    },
    {
      name: 'keeps the older pages that were already loaded, and where the next one starts',
      loaded: list(['09-05', '09-04', '09-03', '09-02', '09-01'], '2026-09-01'),
      newest: page(['09-06', '09-05'], '2026-09-05'),
      days: ['09-06', '09-05', '09-04', '09-03', '09-02', '09-01'],
      nextCursor: '2026-09-01',
    },
    {
      name: 'takes the page\'s cursor when the page reaches past everything that was loaded',
      loaded: list(['09-05', '09-04'], '2026-09-04'),
      newest: page(['09-06', '09-05', '09-04', '09-03'], '2026-09-03'),
      days: ['09-06', '09-05', '09-04', '09-03'],
      nextCursor: '2026-09-03',
    },
    {
      name: 'takes the quotes from the page when a list that was empty gets its first page',
      loaded: list([], null),
      newest: page(['09-02', '09-01'], null),
      days: ['09-02', '09-01'],
      nextCursor: null,
    },
    {
      name: 'drops a loaded quote that is no longer on the server, inside the page range',
      loaded: list(['09-05', '09-04', '09-03'], null),
      newest: page(['09-05', '09-03'], null),
      days: ['09-05', '09-03'],
      nextCursor: null,
    },
    {
      name: 'ends up empty when the server has no quotes any more',
      loaded: list(['09-05', '09-04'], '2026-09-04'),
      newest: page([], null),
      days: [],
      nextCursor: null,
    },
  ];

  it.each(cases)('$name', ({ loaded, newest, days: expected, nextCursor }) => {
    const merged = mergeNewestPage(loaded, newest);

    expect(days(merged)).toEqual(expected);
    expect(merged.nextCursor).toBe(nextCursor);
  });

  it('shows a quote that changed on the server as the server now has it', () => {
    const loaded = list(['09-05', '09-04'], null);
    const newest: HistoryPage = {
      items: [quote('09-05', 'A typo, fixed'), quote('09-04')],
      next_cursor: null,
    };

    const merged = mergeNewestPage(loaded, newest);

    expect(merged.items[0].text).toBe('A typo, fixed');
  });

  it('keeps one quote for a day when another quote took that day', () => {
    const loaded = list(['09-05', '09-04'], null);
    const swappedIn = { ...quote('09-04'), id: 77, text: 'Scheduled for the same day instead' };
    const newest: HistoryPage = { items: [quote('09-05'), swappedIn], next_cursor: null };

    const merged = mergeNewestPage(loaded, newest);

    expect(merged.items.map((item) => item.text)).toEqual(['Quote of 09-05', 'Scheduled for the same day instead']);
  });

  it('does not show a rescheduled quote twice', () => {
    // The quote of 09-02 was moved to 09-06: it is on the new page, and still in the old list.
    const moved = { ...quote('09-02'), published_on: '2026-09-06' };
    const loaded = list(['09-05', '09-04', '09-03', '09-02'], null);
    const newest: HistoryPage = {
      items: [moved, quote('09-05'), quote('09-04')],
      next_cursor: '2026-09-04',
    };

    const merged = mergeNewestPage(loaded, newest);

    expect(merged.items.map((item) => item.id)).toEqual([902, 905, 904, 903]);
    expect(merged.nextCursor).toBeNull();
  });

  it('does not change the list it was given', () => {
    const loaded = list(['09-05', '09-04'], '2026-09-04');
    const before = JSON.stringify(loaded);

    mergeNewestPage(loaded, page(['09-06', '09-05'], '2026-09-05'));

    expect(JSON.stringify(loaded)).toBe(before);
  });
});

describe('reachesLoadedItems', () => {
  const cases: { name: string; newest: HistoryPage; newestShown: string | null; reaches: boolean }[] = [
    {
      name: 'is true when nothing is loaded yet',
      newest: page(['09-07', '09-06'], '2026-09-06'),
      newestShown: null,
      reaches: true,
    },
    {
      name: 'is true when the page reaches back past the newest quote shown',
      newest: page(['09-07', '09-06', '09-05', '09-04'], '2026-09-04'),
      newestShown: '2026-09-05',
      reaches: true,
    },
    {
      name: 'is true when the page ends on the newest quote shown',
      newest: page(['09-07', '09-06', '09-05'], '2026-09-05'),
      newestShown: '2026-09-05',
      reaches: true,
    },
    {
      name: 'is false when quotes between the page and the newest one shown may be missing',
      newest: page(['09-30', '09-29'], '2026-09-29'),
      newestShown: '2026-09-05',
      reaches: false,
    },
    {
      name: 'is true for an empty page, which is the whole answer',
      newest: page([], null),
      newestShown: '2026-09-05',
      reaches: true,
    },
  ];

  it.each(cases)('$name', ({ newest, newestShown, reaches }) => {
    expect(reachesLoadedItems(newest, newestShown)).toBe(reaches);
  });
});
