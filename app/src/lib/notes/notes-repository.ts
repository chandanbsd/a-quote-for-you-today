import {
  emptyDocument,
  mergeDocuments,
  removeNote as removeNoteFrom,
  sortedNotes,
  upsertNote,
  type ExportedDocument,
  type MergeCounts,
  type Note,
  type NotesDocument,
  type QuoteRef,
} from './notes-core';
import type { LoadReport, NotesFileStore } from './notes-file-store';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export type NotesRepository = {
  /** Reads the notes from disk. Call once at startup, before rendering screens. */
  load(): Promise<LoadReport>;
  getNote(quoteUuid: string): Note | undefined;
  /** Most recently edited first. The same array until a note changes. */
  listNotes(): readonly Note[];
  /** Updates memory now and writes to disk after the debounce. Whitespace-only text removes the note. */
  saveNote(quote: QuoteRef, text: string): void;
  removeNote(quoteUuid: string): Promise<void>;
  /** Writes any pending change now and waits for in-flight writes. */
  flush(): Promise<void>;
  exportDocument(): ExportedDocument;
  /** `skipped` is the validation step's count of rejected entries; it is passed through to the result. */
  importDocument(incoming: NotesDocument, skipped: number): Promise<MergeCounts>;
  getSaveState(): SaveState;
  /** Calls `listener` after every observable change, to a note or to the save state. */
  subscribe(listener: () => void): () => void;
};

export type NotesRepositoryOptions = {
  store: NotesFileStore;
  now?: () => Date;
  debounceMs?: number;
};

export function createNotesRepository({
  store,
  now = () => new Date(),
  debounceMs = 600,
}: NotesRepositoryOptions): NotesRepository {
  let document: NotesDocument = emptyDocument();
  let sorted: { source: NotesDocument; notes: readonly Note[] } | null = null;
  let saveState: SaveState = 'idle';
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();

  function emit() {
    listeners.forEach((listener) => listener());
  }

  function clearTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  // Saves run one after another so a write never starts before the previous
  // one finished; each run writes whatever the document is when it starts.
  function persist(): Promise<void> {
    clearTimer();
    chain = chain.then(async () => {
      if (!dirty) return;
      const snapshot = document;
      dirty = false;
      saveState = 'saving';
      emit();
      try {
        await store.save(snapshot);
        // An edit made while this write was running keeps the state at 'saving'.
        if (!dirty) {
          saveState = 'saved';
          emit();
        }
      } catch {
        dirty = true;
        saveState = 'error';
        emit();
      }
    });
    return chain;
  }

  function markDirty(next: NotesDocument) {
    document = next;
    dirty = true;
    saveState = 'saving';
    emit();
  }

  return {
    async load() {
      const report = await store.load(now());
      document = report.document;
      dirty = false;
      saveState = 'idle';
      emit();
      return report;
    },

    getNote(quoteUuid) {
      return document.notes.find((note) => note.quoteUuid === quoteUuid);
    },

    listNotes() {
      // Re-sorted only when the document is replaced, so callers (and
      // useSyncExternalStore) see an unchanged list as the same array.
      if (sorted === null || sorted.source !== document) {
        sorted = { source: document, notes: sortedNotes(document) };
      }
      return sorted.notes;
    },

    saveNote(quote, text) {
      const next = upsertNote(document, quote, text, now());
      if (next === document) return;
      markDirty(next);
      clearTimer();
      timer = setTimeout(() => {
        void persist();
      }, debounceMs);
    },

    async removeNote(quoteUuid) {
      const next = removeNoteFrom(document, quoteUuid);
      if (next === document) return;
      markDirty(next);
      await persist();
    },

    flush() {
      return persist();
    },

    exportDocument() {
      return { ...document, exportedAt: now().toISOString() };
    },

    async importDocument(incoming, skipped) {
      await persist();
      const merged = mergeDocuments(document, incoming);
      if (merged.counts.added + merged.counts.updated > 0) {
        // Save first: if the write fails the in-memory notes stay untouched.
        await store.save(merged.document);
        document = merged.document;
        emit();
      }
      return { ...merged.counts, skipped };
    },

    getSaveState() {
      return saveState;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
