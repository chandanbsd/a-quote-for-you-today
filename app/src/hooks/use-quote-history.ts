import { useCallback, useEffect, useRef, useState } from 'react';

import { useRefreshOnNewDay } from '@/hooks/use-refresh-on-new-day';
import { fetchJson } from '@/lib/api-client';
import { mergeNewestPage, reachesLoadedItems } from '@/lib/merge-history';
import { utcDay } from '@/lib/utc-day';
import type { HistoryItem, HistoryPage } from '@/types/quote';
import type { RefreshStatus } from '@/types/refresh';

const PAGE_SIZE = 20;

type HistoryState = {
  status: 'loading' | 'success' | 'error';
  items: HistoryItem[];
  nextCursor: string | null;
  isLoadingMore: boolean;
  loadMoreError: boolean;
};

const INITIAL_STATE: HistoryState = {
  status: 'loading',
  items: [],
  nextCursor: null,
  isLoadingMore: false,
  loadMoreError: false,
};

function historyPath(before: string | null): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) params.set('before', before);
  return `/api/v1/quotes/history?${params.toString()}`;
}

export function useQuoteHistory() {
  const [state, setState] = useState<HistoryState>(INITIAL_STATE);
  // Kept apart from `state` so the list stays on screen while a refresh runs.
  const [refreshStatus, setRefreshStatus] = useState<RefreshStatus>('idle');
  // The UTC day the newest page on screen was asked for, or null while there is none.
  // The day the request went out on, as in `useTodayQuote`, which explains why.
  const [loadedOn, setLoadedOn] = useState<string | null>(null);
  // Whether a refresh is out. A ref rather than state because refresh() has to
  // see the answer at once, before React has re-rendered.
  const refreshInFlight = useRef(false);
  // Generation counter: bumped by loadFirstPage BEFORE it resets state, so
  // any loadMore() fetch already in flight can tell its own response is
  // stale (either because retry()/loadFirstPage ran in the meantime, or —
  // since React may invoke a functional setState updater more than once,
  // e.g. under the react-compiler experiment — because this exact loadMore
  // invocation's updater body ran twice) and skip mutating state.
  const generation = useRef(0);

  const loadFirstPage = useCallback(() => {
    const gen = ++generation.current;
    const day = utcDay();
    setRefreshStatus('idle');
    setLoadedOn(null);
    setState(INITIAL_STATE);
    fetchJson<HistoryPage>(historyPath(null))
      .then((page) => {
        if (generation.current !== gen) return;
        setState({
          status: 'success',
          items: page.items,
          nextCursor: page.next_cursor,
          isLoadingMore: false,
          loadMoreError: false,
        });
        setLoadedOn(day);
      })
      .catch(() => {
        if (generation.current !== gen) return;
        setState({ ...INITIAL_STATE, status: 'error' });
      });
  }, []);

  // Fetch the newest page again without taking the list off the screen, and lay
  // it over what is shown. A failure leaves the list as it was.
  const refresh = useCallback(() => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshStatus('refreshing');
    const gen = generation.current;
    const day = utcDay();
    const newestShown = state.items[0]?.published_on ?? null;
    fetchJson<HistoryPage>(historyPath(null))
      .then((page) => {
        // The list was loaded from scratch while this was out; that answer is the newer one.
        if (generation.current !== gen) return;
        if (!reachesLoadedItems(page, newestShown)) {
          // More quotes were published than one page holds: start over, rather
          // than leave a hole between the new quotes and the ones shown.
          loadFirstPage();
          return;
        }
        setState((latest) => ({ ...latest, status: 'success', ...mergeNewestPage(latest, page) }));
        setLoadedOn(day);
        setRefreshStatus('idle');
      })
      .catch(() => {
        if (generation.current === gen) setRefreshStatus('failed');
      })
      .finally(() => {
        refreshInFlight.current = false;
      });
  }, [loadFirstPage, state.items]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  // A new quote joins the list at 00:00 UTC. When the app comes back to the front on a
  // later day, fetch the newest page; the list stays on screen while it does.
  useRefreshOnNewDay(loadedOn, refresh);

  const loadMore = useCallback(() => {
    const gen = generation.current;
    setState((current) => {
      if (current.status !== 'success' || current.isLoadingMore || !current.nextCursor) {
        return current;
      }
      const cursor = current.nextCursor;
      fetchJson<HistoryPage>(historyPath(cursor))
        .then((page) => {
          if (generation.current !== gen) return;
          setState((latest) => ({
            ...latest,
            items: [...latest.items, ...page.items],
            nextCursor: page.next_cursor,
            isLoadingMore: false,
            loadMoreError: false,
          }));
        })
        .catch(() => {
          if (generation.current !== gen) return;
          setState((latest) => ({ ...latest, isLoadingMore: false, loadMoreError: true }));
        });
      return { ...current, isLoadingMore: true, loadMoreError: false };
    });
  }, []);

  return { ...state, refreshStatus, loadMore, retry: loadFirstPage, refresh };
}
