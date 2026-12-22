import { useCallback, useSyncExternalStore } from 'react';

import { useNotesRepository } from '@/lib/notes/notes-context';
import type { Note, QuoteRef } from '@/lib/notes/notes-core';
import type { SaveState } from '@/lib/notes/notes-repository';

// These hooks subscribe to the values themselves rather than to a change
// counter. The React Compiler caches whatever a component reads from the
// repository while rendering, so only a value returned by useSyncExternalStore
// is known to change over time.

/** The note for one quote, plus actions. Re-renders when the repository changes. */
export function useNote(quote: QuoteRef): {
  note: Note | undefined;
  saveState: SaveState;
  save: (text: string) => void;
  remove: () => Promise<void>;
  flush: () => Promise<void>;
} {
  const repository = useNotesRepository();
  const { uuid, text: quoteText, author, publishedOn } = quote;

  const readNote = () => repository.getNote(uuid);
  const note = useSyncExternalStore(repository.subscribe, readNote, readNote);
  const saveState = useSyncExternalStore(
    repository.subscribe,
    repository.getSaveState,
    repository.getSaveState
  );

  const save = useCallback(
    (text: string) => repository.saveNote({ uuid, text: quoteText, author, publishedOn }, text),
    [repository, uuid, quoteText, author, publishedOn]
  );
  const remove = useCallback(() => repository.removeNote(uuid), [repository, uuid]);
  const flush = useCallback(() => repository.flush(), [repository]);

  return { note, saveState, save, remove, flush };
}

/** The stored note for a uuid, for screens that only know the uuid. */
export function useStoredNote(uuid: string | undefined): Note | undefined {
  const repository = useNotesRepository();
  const readNote = () => (uuid === undefined ? undefined : repository.getNote(uuid));
  return useSyncExternalStore(repository.subscribe, readNote, readNote);
}
