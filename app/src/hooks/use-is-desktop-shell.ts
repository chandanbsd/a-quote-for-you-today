import { useSyncExternalStore } from 'react';

import { isDesktopShell } from '@/lib/is-desktop-shell';

// Whether the page is inside the desktop shell never changes while it is open.
const subscribe = () => () => undefined;

/**
 * `isDesktopShell()` for use while rendering. The static export and the first
 * client render both answer `false`, so the server's HTML and the hydrating
 * page agree; the real answer arrives right after, without a mismatch.
 */
export function useIsDesktopShell(): boolean {
  return useSyncExternalStore(subscribe, isDesktopShell, () => false);
}
