import { useCallback, useEffect, useRef, useState } from 'react';

import { useRefreshOnNewDay } from '@/hooks/use-refresh-on-new-day';
import { fetchJson } from '@/lib/api-client';
import { utcDay } from '@/lib/utc-day';
import type { TodayQuote } from '@/types/quote';
import type { RefreshStatus } from '@/types/refresh';

export type TodayQuoteState =
  | { status: 'loading'; quote: null }
  | { status: 'success'; quote: TodayQuote }
  | { status: 'error'; quote: null };

export function useTodayQuote() {
  const [state, setState] = useState<TodayQuoteState>({ status: 'loading', quote: null });
  // Kept apart from `state` so the quote stays on screen while a refresh runs.
  const [refreshStatus, setRefreshStatus] = useState<RefreshStatus>('idle');
  // The UTC day the quote on screen was asked for, or null while there is none. It is
  // the day the request went out on, not the day the answer came back on: a request
  // that crosses midnight may bring the old day's quote, and the next return to the
  // app should ask again.
  const [loadedOn, setLoadedOn] = useState<string | null>(null);
  // Whether a refresh is out. A ref rather than state because refresh() has to
  // see the answer at once, before React has re-rendered (a held key repeats
  // faster than that).
  const refreshInFlight = useRef(false);

  const load = useCallback(() => {
    const day = utcDay();
    setRefreshStatus('idle');
    setLoadedOn(null);
    setState({ status: 'loading', quote: null });
    fetchJson<TodayQuote>('/api/v1/quote/today')
      .then((quote) => {
        setState({ status: 'success', quote });
        setLoadedOn(day);
      })
      .catch(() => setState({ status: 'error', quote: null }));
  }, []);

  // Fetch the quote again without taking the current one off the screen: it is
  // replaced when the answer arrives, and kept if the request fails.
  const refresh = useCallback(() => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    const day = utcDay();
    setRefreshStatus('refreshing');
    fetchJson<TodayQuote>('/api/v1/quote/today')
      .then((quote) => {
        setState({ status: 'success', quote });
        setLoadedOn(day);
        setRefreshStatus('idle');
      })
      .catch(() => setRefreshStatus('failed'))
      .finally(() => {
        refreshInFlight.current = false;
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // The quote changes at 00:00 UTC. When the app comes back to the front on a later
  // day, fetch the new one; the old one stays on screen until it arrives.
  useRefreshOnNewDay(loadedOn, refresh);

  return { ...state, refreshStatus, retry: load, refresh };
}
