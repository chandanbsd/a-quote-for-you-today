import { Platform } from 'react-native';

import { isDesktopShell } from '@/lib/is-desktop-shell';

import { isUuid } from './notes-core';

/**
 * Notes need on-device file storage: phones and tablets have it, and so does the
 * desktop shell, which reports itself as `web`. A plain browser has none.
 */
export function notesSupportedHere(): boolean {
  return Platform.OS !== 'web' || isDesktopShell();
}

/**
 * Notes are keyed on the quote's uuid, which older API deployments omit. A
 * value that is not a lowercase uuid is treated as absent: a note keyed on it
 * could not be read back from the app's own file.
 */
export function notesAvailable(uuid: string | null | undefined): uuid is string {
  return notesSupportedHere() && isUuid(uuid);
}
