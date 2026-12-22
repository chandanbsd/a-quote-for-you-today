import { useEffect, useRef } from 'react';

import { isDesktopShell } from '@/lib/is-desktop-shell';

/** What a key press says, as far as this file cares. */
type KeyPress = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;

/**
 * Whether a key press asks to refresh: Command-R (Control-R on Windows and
 * Linux), or F5. A press with Shift or Option is something else (a hard reload,
 * a different command) and is left alone.
 */
function isRefreshShortcut(press: KeyPress): boolean {
  if (press.shiftKey || press.altKey) return false;
  if (press.key === 'F5') return !press.metaKey && !press.ctrlKey;
  return (press.metaKey || press.ctrlKey) && press.key.toLowerCase() === 'r';
}

/**
 * In the desktop window, Command-R, Control-R and F5 call `onRefresh`. A browser is
 * left alone: its own reload does the job there. Pass `enabled` false from a
 * screen that is not the one shown, because the tabs stay mounted behind it.
 */
export function useRefreshShortcut(onRefresh: () => void, enabled = true) {
  // The newest callback, read when a key is pressed. Listening again each time it
  // changes would work, but History's changes whenever its list does.
  const latest = useRef(onRefresh);
  useEffect(() => {
    latest.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled || !isDesktopShell()) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isRefreshShortcut(event)) return;
      // Windows and Linux web views reload the whole page on these keys, which would
      // throw away the app's state, so the page takes them first. A held key repeats.
      event.preventDefault();
      if (!event.repeat) latest.current();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
