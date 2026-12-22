import { useSyncExternalStore } from 'react';

import { useNotesRepository } from '@/lib/notes/notes-context';
import type { Note } from '@/lib/notes/notes-core';

/** All notes, most recently edited first. */
export function useNotesList(): readonly Note[] {
  const repository = useNotesRepository();
  // The repository returns the same array until a note changes, which is what
  // useSyncExternalStore needs from a snapshot.
  return useSyncExternalStore(repository.subscribe, repository.listNotes, repository.listNotes);
}
