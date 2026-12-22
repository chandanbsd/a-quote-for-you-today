/**
 * What the merge needs to know about a quote. Spelled out here, instead of
 * importing the app's `HistoryItem`, so `lib/` keeps importing nothing from the
 * rest of the app; `HistoryItem` fits it, and the functions hand it back.
 */
type Dated = { id: number; published_on: string };

/** The quotes History is showing, newest first, and where the next older page starts. */
export type HistoryList<T extends Dated> = {
  items: T[];
  nextCursor: string | null;
};

/** One page of the API's history answer. */
type Page<T extends Dated> = {
  items: T[];
  next_cursor: string | null;
};

/**
 * Whether `page`, the newest quotes the API has, runs back far enough to meet
 * the quotes already shown. It does when its oldest quote is no newer than the
 * newest one shown (`newestShown`, a `published_on` date). If it is newer, quotes
 * between the two may be missing, and laying the page over the list would leave
 * a hole in it. ISO dates compare correctly as plain strings.
 */
export function reachesLoadedItems<T extends Dated>(page: Page<T>, newestShown: string | null): boolean {
  if (newestShown === null || page.items.length === 0) return true;
  const oldestOnPage = page.items[page.items.length - 1].published_on;
  return oldestOnPage <= newestShown;
}

/**
 * Lays `page`, the newest quotes the API has, over the list already loaded: the
 * page wins for every day it covers, and the older quotes that were already
 * loaded stay behind it, with the cursor that goes with them.
 *
 * Only call it when `reachesLoadedItems` is true. Returns a new list; `loaded`
 * is left alone, so it is safe inside a state updater that React may run twice.
 */
export function mergeNewestPage<T extends Dated>(loaded: HistoryList<T>, page: Page<T>): HistoryList<T> {
  if (page.items.length === 0) return { items: [], nextCursor: null };

  const oldestOnPage = page.items[page.items.length - 1].published_on;
  const idsOnPage = new Set(page.items.map((item) => item.id));
  // The id check matters when a quote was rescheduled: it is on the page under
  // its new date and still in the list under its old one.
  const older = loaded.items.filter(
    (item) => item.published_on < oldestOnPage && !idsOnPage.has(item.id)
  );

  return {
    items: [...page.items, ...older],
    // Older quotes kept: the list still ends where it did, so its cursor still
    // fits. None kept: the page is the whole list, and its cursor is the one.
    nextCursor: older.length > 0 ? loaded.nextCursor : page.next_cursor,
  };
}
