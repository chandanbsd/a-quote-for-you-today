import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { utcDay } from '@/lib/utc-day';

/**
 * Calls `refresh` when the app comes back to the front on a different UTC day than
 * the one the data was fetched on (`loadedOn`, as `utcDay` writes it). The API's
 * "today" changes at 00:00 UTC, and a screen that stays mounted would otherwise keep
 * yesterday's quote until the app is relaunched.
 *
 * It does not refresh on every return, only when the day has changed: the data
 * changes once a day, and a request each time the reader switches apps would cost
 * battery and server time for nothing. A refresh that fails leaves `loadedOn` as it
 * was, so the next return tries again. Pass `null` while nothing has loaded: there is
 * nothing to bring up to date, and a failed first load has its own "Try again".
 */
export function useRefreshOnNewDay(loadedOn: string | null, refresh: () => void) {
  // The newest values, read when the app comes back. Listening again each time they
  // change would work, but History's `refresh` changes whenever its list does.
  const latest = useRef({ loadedOn, refresh });
  useEffect(() => {
    latest.current = { loadedOn, refresh };
  });

  useEffect(() => {
    const refreshIfNewDay = () => {
      const { loadedOn, refresh } = latest.current;
      // A different day, not only a later one: a device clock set back should ask
      // the server too, which knows the real day.
      if (loadedOn !== null && loadedOn !== utcDay()) refresh();
    };

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshIfNewDay();
    });

    // On the web `AppState` is built on `visibilitychange`, and a window that stays
    // visible does not fire it: switching to another app and back sends only `blur` and
    // then `focus` (measured in a macOS WKWebView window). So the window's `focus` counts
    // as coming back too. A phone has no such events, so ask before listening.
    const hasWindowEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWindowEvents) window.addEventListener('focus', refreshIfNewDay);

    return () => {
      subscription.remove();
      if (hasWindowEvents) window.removeEventListener('focus', refreshIfNewDay);
    };
  }, []);
}
