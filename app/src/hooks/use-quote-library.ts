import { useCallback, useEffect, useRef, useState } from 'react';

import { useRefreshOnNewDay } from '@/hooks/use-refresh-on-new-day';
import { fetchJson } from '@/lib/api-client';
import { mergeNewestPage, reachesLoadedItems } from '@/lib/merge-history';
import { addQuotes } from '@/lib/philosopher/library';
import { utcDay } from '@/lib/utc-day';
import type { HistoryItem, HistoryPage } from '@/types/quote';

// The most the API gives in one page (`maxHistoryLimit` in api/internal/httpapi),
// so the whole library takes as few requests as possible.
const PAGE_SIZE = 50;

type LibraryState = {
  status: 'loading' | 'ready' | 'error';
  items: HistoryItem[];
  /** The UTC day the newest page was asked for, or null until the library has been read to the end. */
  loadedOn: string | null;
};

const LOADING: LibraryState = { status: 'loading', items: [], loadedOn: null };

function historyPath(before: string | null): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) params.set('before', before);
  return `/api/v1/quotes/history?${params.toString()}`;
}

/**
 * The whole library of quotes, read page by page through the same History
 * endpoint the History tab uses, and kept in memory. The chatbot searches this
 * list on the phone, so what a person types is never sent to the API.
 *
 * `status` is `'loading'` until the last page is in: a half-read library would
 * answer "nothing found" for a theme whose quotes are on a page not read yet. If a
 * page fails the status is `'error'` and `items` holds the pages that did arrive;
 * `retry()` reads everything again from the newest page.
 *
 * Like the other data hooks, it fetches the newest page again when the app comes
 * back to the front on a later UTC day, and lays it over what it holds.
 */
export function useQuoteLibrary() {
  const [state, setState] = useState<LibraryState>(LOADING);
  // Whether a refresh is out. A ref, not state, because refresh() has to see the
  // answer at once, before React has re-rendered.
  const refreshInFlight = useRef(false);
  // Bumped whenever a read starts and when the screen goes away. A request that
  // finds the number changed knows its answer is stale (the library was read again
  // meanwhile, or nobody is looking any more) and drops it, as `useQuoteHistory` does.
  const generation = useRef(0);

  const readAll = useCallback(async () => {
    const gen = ++generation.current;
    const day = utcDay();
    setState(LOADING);

    let items: HistoryItem[] = [];
    let before: string | null = null;
    try {
      // `do ... while` because the first request has no cursor, which is also what
      // "no more pages" looks like: the body runs once before the cursor is checked.
      do {
        const page: HistoryPage = await fetchJson<HistoryPage>(historyPath(before));
        if (generation.current !== gen) return;
        items = addQuotes(items, page.items);
        // Pages go back in time. A cursor that does not move back would be asked for
        // for ever; the quotes of this page are kept, as they are on any failed page.
        if (before !== null && page.next_cursor !== null && page.next_cursor >= before) {
          throw new Error('The history cursor did not move back');
        }
        before = page.next_cursor;
      } while (before !== null);
    } catch {
      if (generation.current !== gen) return;
      setState({ status: 'error', items, loadedOn: null });
      return;
    }
    setState({ status: 'ready', items, loadedOn: day });
  }, []);

  useEffect(() => {
    readAll();
    return () => {
      generation.current++;
    };
  }, [readAll]);

  // Fetch the newest page again without taking the library away, and lay it over
  // what is held. A failure changes nothing, so the next return tries again.
  const refresh = useCallback(() => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    const gen = generation.current;
    const day = utcDay();
    const newestHeld = state.items[0]?.published_on ?? null;
    fetchJson<HistoryPage>(historyPath(null))
      .then((page) => {
        if (generation.current !== gen) return;
        if (!reachesLoadedItems(page, newestHeld)) {
          // More quotes were published than one page holds: read it all again,
          // rather than leave a hole between the new quotes and the ones held.
          readAll();
          return;
        }
        // The library was read to the end, so it has no cursor left to keep.
        setState((latest) => ({
          status: 'ready',
          items: mergeNewestPage({ items: latest.items, nextCursor: null }, page).items,
          loadedOn: day,
        }));
      })
      .catch(() => {})
      .finally(() => {
        refreshInFlight.current = false;
      });
  }, [readAll, state.items]);

  useRefreshOnNewDay(state.loadedOn, refresh);

  return { status: state.status, items: state.items, retry: readAll };
}
