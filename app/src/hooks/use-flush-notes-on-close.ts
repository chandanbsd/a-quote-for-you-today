import { useEffect } from 'react';

import { isDesktopShell } from '@/lib/is-desktop-shell';
import { flushNotesOnClose } from '@/lib/notes/tauri-flush-on-close';
import type { NotesRepository } from '@/lib/notes/notes-repository';

/**
 * In the desktop shell, saves pending note edits before the window closes.
 * Call it once, from the root layout. Does nothing anywhere else.
 */
export function useFlushNotesOnClose(repository: Pick<NotesRepository, 'flush'>): void {
  useEffect(() => {
    if (!isDesktopShell()) return;

    let stop: (() => void) | undefined;
    let unmounted = false;

    flushNotesOnClose(repository).then(
      (remove) => {
        // The screen may have gone while the registration was on its way.
        if (unmounted) remove();
        else stop = remove;
      },
      () => {
        // Without the window API the app still works; edits are saved as they were before.
      }
    );

    return () => {
      unmounted = true;
      stop?.();
    };
  }, [repository]);
}
