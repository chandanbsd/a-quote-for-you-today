import { Platform } from 'react-native';

import { isDesktopShell } from '@/lib/is-desktop-shell';

import { createExpoFileOps } from './expo-file-ops';
import { emptyDocument } from './notes-core';
import { createNotesFileStore, type NotesFileStore } from './notes-file-store';
import { createNotesRepository } from './notes-repository';
import { createTauriFileOps } from './tauri-file-ops';

// A plain browser has no file storage and the notes UI is hidden there, so the
// repository gets a store that never persists anything.
const webStore: NotesFileStore = {
  load: async () => ({ document: emptyDocument(), status: 'empty', keptAside: [] }),
  save: async () => undefined,
};

// Same JSON and same safe-write store everywhere; only the file operations differ.
function chooseStore(): NotesFileStore {
  if (isDesktopShell()) return createNotesFileStore(createTauriFileOps());
  if (Platform.OS === 'web') return webStore;
  return createNotesFileStore(createExpoFileOps());
}

/** The single notes repository the app uses. Loaded once by the root layout. */
export const notesRepository = createNotesRepository({ store: chooseStore() });
