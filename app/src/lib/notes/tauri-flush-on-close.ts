import { getCurrentWindow } from '@tauri-apps/api/window';

import type { NotesRepository } from './notes-repository';

/** The longest the window waits for the last save before it closes anyway. */
export const CLOSE_FLUSH_TIMEOUT_MS = 3000;

/**
 * Desktop only. Closing the window ends the page without it ever being hidden
 * first, so the app-state flush the phones rely on never runs and the last
 * keystrokes, still inside the autosave delay, would be lost. Tauri waits for
 * this handler and then closes the window.
 *
 * The handler always finishes: a failed save or a stuck disk must never leave a
 * window that cannot be closed. Returns the function that removes the handler.
 */
export async function flushNotesOnClose(
  repository: Pick<NotesRepository, 'flush'>
): Promise<() => void> {
  return getCurrentWindow().onCloseRequested(async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, CLOSE_FLUSH_TIMEOUT_MS);
    });
    try {
      await Promise.race([repository.flush().catch(() => undefined), gaveUp]);
    } finally {
      clearTimeout(timer);
    }
  });
}
