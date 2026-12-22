import type { MemoryFileOps } from '@/test-utils/memory-file-ops';
import { createTestRepository } from '@/test-utils/test-repository';

import { emptyDocument, type Note, type QuoteRef } from './notes-core';
import { NOTES_FILE, NOTES_TMP } from './notes-file-store';

const NOW = new Date('2026-10-11T09:00:00.000Z');
const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

function persisted(ops: MemoryFileOps) {
  const raw = ops.files.get(NOTES_FILE);
  return raw === undefined ? null : JSON.parse(raw);
}

function incomingNote(overrides: Partial<Note> = {}): Note {
  return {
    quoteUuid: QUOTE.uuid,
    text: 'from the backup',
    createdAt: '2026-10-01T09:00:00.000Z',
    updatedAt: '2026-10-01T09:00:00.000Z',
    quote: { text: QUOTE.text, author: 'Socrates', publishedOn: '2026-09-05' },
    ...overrides,
  };
}

describe('NotesRepository', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('loads what is on disk', async () => {
    const first = createTestRepository();
    await first.repository.load();
    first.repository.saveNote(QUOTE, 'remembered');
    await first.repository.flush();

    const second = createTestRepository({ initialFiles: Object.fromEntries(first.ops.files) });
    const report = await second.repository.load();

    expect(report.status).toBe('loaded');
    expect(second.repository.getNote(QUOTE.uuid)?.text).toBe('remembered');
  });

  it('exposes a saved note immediately and persists it after the debounce', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();

    repository.saveNote(QUOTE, 'A thought');

    expect(repository.getNote(QUOTE.uuid)?.text).toBe('A thought');
    expect(repository.getSaveState()).toBe('saving');
    expect(persisted(ops)).toBeNull();

    await jest.advanceTimersByTimeAsync(600);

    expect(persisted(ops).notes[0].text).toBe('A thought');
    expect(repository.getSaveState()).toBe('saved');
  });

  it('writes once, with the latest text, when typing continues inside the debounce window', async () => {
    const { repository, ops, store } = createTestRepository();
    const save = jest.spyOn(store, 'save');
    await repository.load();

    repository.saveNote(QUOTE, 'a');
    await jest.advanceTimersByTimeAsync(400);
    repository.saveNote(QUOTE, 'ab');
    await jest.advanceTimersByTimeAsync(400);
    expect(persisted(ops)).toBeNull();

    await jest.advanceTimersByTimeAsync(200);

    expect(save).toHaveBeenCalledTimes(1);
    expect(persisted(ops).notes[0].text).toBe('ab');
  });

  it('flush persists immediately without waiting for the debounce', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();

    repository.saveNote(QUOTE, 'now');
    await repository.flush();

    expect(persisted(ops).notes[0].text).toBe('now');
    expect(repository.getSaveState()).toBe('saved');
  });

  it('removes the note when whitespace-only text is saved', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'to be cleared');
    await repository.flush();

    repository.saveNote(QUOTE, '   ');
    await repository.flush();

    expect(repository.getNote(QUOTE.uuid)).toBeUndefined();
    expect(persisted(ops).notes).toEqual([]);
  });

  it('removeNote deletes immediately and persists', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'bye');
    await repository.flush();

    await repository.removeNote(QUOTE.uuid);

    expect(repository.getNote(QUOTE.uuid)).toBeUndefined();
    expect(persisted(ops).notes).toEqual([]);
  });

  it('keeps edits made while a save is in flight', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'first');

    const hold = ops.hold('write', NOTES_TMP);
    const flushing = repository.flush();
    // Let the flush start writing; it is now blocked on the held write.
    await jest.advanceTimersByTimeAsync(0);

    repository.saveNote(QUOTE, 'second');
    hold.release();
    await flushing;
    await repository.flush();

    expect(persisted(ops).notes[0].text).toBe('second');
    expect(repository.getSaveState()).toBe('saved');
  });

  it('reports an error when a write fails, keeps the text in memory, and recovers on the next flush', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();

    ops.failNext('write', NOTES_TMP);
    repository.saveNote(QUOTE, 'will fail once');
    await jest.advanceTimersByTimeAsync(600);

    expect(repository.getSaveState()).toBe('error');
    expect(repository.getNote(QUOTE.uuid)?.text).toBe('will fail once');

    await repository.flush();

    expect(repository.getSaveState()).toBe('saved');
    expect(persisted(ops).notes[0].text).toBe('will fail once');
  });

  describe('importDocument', () => {
    it('adds notes, persists them, and reports the parse step’s skipped count', async () => {
      const { repository, ops } = createTestRepository();
      await repository.load();

      const counts = await repository.importDocument(
        { ...emptyDocument(), notes: [incomingNote()] },
        2
      );

      expect(counts).toEqual({ added: 1, updated: 0, unchanged: 0, skipped: 2 });
      expect(repository.getNote(QUOTE.uuid)?.text).toBe('from the backup');
      expect(persisted(ops).notes).toHaveLength(1);
    });

    it('brings back a note that was deleted on this device when an older backup is imported', async () => {
      const { repository } = createTestRepository();
      await repository.load();
      repository.saveNote(QUOTE, 'will be deleted');
      await repository.flush();
      await repository.removeNote(QUOTE.uuid);
      expect(repository.getNote(QUOTE.uuid)).toBeUndefined();

      const counts = await repository.importDocument(
        { ...emptyDocument(), notes: [incomingNote({ text: 'will be deleted' })] },
        0
      );

      expect(counts.added).toBe(1);
      expect(repository.getNote(QUOTE.uuid)?.text).toBe('will be deleted');
    });

    it('changes nothing in memory when saving the merged result fails', async () => {
      const { repository, ops } = createTestRepository();
      await repository.load();

      ops.failNext('write', NOTES_TMP);
      await expect(
        repository.importDocument({ ...emptyDocument(), notes: [incomingNote()] }, 0)
      ).rejects.toThrow('injected write failure');

      expect(repository.listNotes()).toEqual([]);
    });

    it('does not rewrite the file when the import changes nothing', async () => {
      const { repository, store } = createTestRepository();
      await repository.load();
      repository.saveNote(QUOTE, 'same');
      await repository.flush();
      const save = jest.spyOn(store, 'save');

      const counts = await repository.importDocument(
        { ...emptyDocument(), notes: [incomingNote({ text: 'same' })] },
        0
      );

      expect(counts).toEqual({ added: 0, updated: 0, unchanged: 1, skipped: 0 });
      expect(save).not.toHaveBeenCalled();
    });
  });

  it('stamps exportedAt from the clock and includes every note', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'exported');

    const exported = repository.exportDocument();

    expect(exported.exportedAt).toBe(NOW.toISOString());
    expect(exported.notes.map((note) => note.text)).toEqual(['exported']);
  });

  it('notifies subscribers on every change, until unsubscribed', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    const listener = jest.fn();
    const unsubscribe = repository.subscribe(listener);

    repository.saveNote(QUOTE, 'hello');

    expect(listener).toHaveBeenCalled();

    unsubscribe();
    listener.mockClear();
    repository.saveNote(QUOTE, 'hello again');
    expect(listener).not.toHaveBeenCalled();
  });

  it('lists notes most recently edited first', async () => {
    let clock = new Date('2026-10-11T09:00:00.000Z');
    const { repository } = createTestRepository({ now: () => clock });
    await repository.load();
    const other: QuoteRef = { ...QUOTE, uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33' };

    repository.saveNote(QUOTE, 'older');
    clock = new Date('2026-10-11T10:00:00.000Z');
    repository.saveNote(other, 'newer');

    expect(repository.listNotes().map((note) => note.text)).toEqual(['newer', 'older']);
  });

  it('keeps the notes it recovered when the repair write fails, and saves new notes alongside them', async () => {
    const earlier = JSON.stringify({
      app: 'my-quote-for-you-today',
      schemaVersion: 1,
      notes: [incomingNote({ text: 'written before the crash' })],
    });
    const { repository, ops } = createTestRepository({ initialFiles: { [NOTES_TMP]: earlier } });
    ops.failNext('write', NOTES_TMP);
    const other: QuoteRef = { ...QUOTE, uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33' };

    await repository.load();
    repository.saveNote(other, 'written after');
    await repository.flush();

    expect(repository.getNote(QUOTE.uuid)?.text).toBe('written before the crash');
    expect(persisted(ops)?.notes.map((note: Note) => note.text).sort()).toEqual([
      'written after',
      'written before the crash',
    ]);
  });

  it('never persists a note that its own strict load would refuse', async () => {
    const { repository, store } = createTestRepository();
    await repository.load();
    const other: QuoteRef = { ...QUOTE, uuid: '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33' };

    repository.saveNote(QUOTE, 'a good note');
    repository.saveNote({ ...QUOTE, uuid: 'NOT-A-UUID' }, 'would poison the file');
    repository.saveNote({ ...other, publishedOn: '2026-09-05T00:00:00Z' }, 'odd date');
    await repository.flush();

    const report = await store.load(NOW);
    expect(report.status).toBe('loaded');
    expect(report.document.notes.map((note) => note.text).sort()).toEqual(['a good note', 'odd date']);
  });

  // useSyncExternalStore reads the list as its snapshot and requires the same
  // value back until something actually changed.
  it('hands out the same list until a note changes, even as the save state moves on', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'first');
    const before = repository.listNotes();

    expect(repository.listNotes()).toBe(before);
    await repository.flush();
    expect(repository.listNotes()).toBe(before);

    repository.saveNote(QUOTE, 'second');
    expect(repository.listNotes()).not.toBe(before);
    expect(repository.listNotes().map((note) => note.text)).toEqual(['second']);
  });
});
