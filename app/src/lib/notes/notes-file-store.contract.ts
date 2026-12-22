import type { MemoryFileOps } from '@/test-utils/memory-file-ops';

import { emptyDocument, type Note, type NotesDocument } from './notes-core';
import {
  NOTES_BAK,
  NOTES_FILE,
  NOTES_TMP,
  createNotesFileStore,
} from './notes-file-store';

const NOW = new Date('2026-10-11T09:00:00.000Z');
const STAMP = '2026-10-11T09-00-00-000Z';
const UUID = '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10';

function documentWith(text: string): NotesDocument {
  const note: Note = {
    quoteUuid: UUID,
    text,
    createdAt: '2026-10-11T08:00:00.000Z',
    updatedAt: '2026-10-11T08:30:00.000Z',
    quote: {
      text: 'The unexamined life is not worth living.',
      author: 'Socrates',
      publishedOn: '2026-09-05',
    },
  };
  return { ...emptyDocument(), notes: [note] };
}

function serialized(text: string): string {
  return JSON.stringify(documentWith(text), null, 2);
}

function textOf(raw: string | undefined): string {
  return JSON.parse(raw ?? 'null').notes[0].text;
}

/** Builds a fresh set of file operations, optionally pre-filled with files, that tests can inspect and make fail. */
export type MakeOps = (initial?: Record<string, string>) => MemoryFileOps;

/**
 * The safe-write behaviour every `FileOps` adapter must show. Run it once per
 * adapter, with a factory for that adapter.
 */
export function describeNotesFileStore(backend: string, makeOps: MakeOps): void {
  describe(`NotesFileStore.load over ${backend}`, () => {
    it('starts empty on first run without creating any file', async () => {
      const ops = makeOps();

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report).toEqual({ document: emptyDocument(), status: 'empty', keptAside: [] });
      expect([...ops.files.keys()]).toEqual([]);
    });

    it('loads notes.json when it is valid', async () => {
      const ops = makeOps({ [NOTES_FILE]: serialized('main') });

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('loaded');
      expect(report.document.notes[0].text).toBe('main');
    });

    it('falls back to the temp file when notes.json is missing, and heals notes.json', async () => {
      const ops = makeOps({
        [NOTES_TMP]: serialized('newest'),
        [NOTES_BAK]: serialized('older'),
      });

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('recovered');
      expect(report.document.notes[0].text).toBe('newest');
      expect(textOf(ops.files.get(NOTES_FILE))).toBe('newest');
      expect(ops.files.has(NOTES_TMP)).toBe(false);
    });

    it('still returns the recovered notes when healing notes.json fails', async () => {
      const ops = makeOps({
        [NOTES_TMP]: serialized('newest'),
        [NOTES_BAK]: serialized('older'),
      });
      ops.failNext('write', NOTES_TMP);

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('recovered');
      expect(report.document.notes[0].text).toBe('newest');
      // The copy it recovered from is still there for the next attempt.
      expect(textOf(ops.files.get(NOTES_TMP))).toBe('newest');
    });

    it('still returns the backup notes when notes.json is unreadable and healing fails', async () => {
      const ops = makeOps({
        [NOTES_FILE]: '{ truncated',
        [NOTES_BAK]: serialized('previous'),
      });
      ops.failNext('write', NOTES_TMP);

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('recovered');
      expect(report.document.notes[0].text).toBe('previous');
    });

    it('falls back to notes.json.bak when notes.json is unreadable, keeping the unreadable file aside', async () => {
      const ops = makeOps({
        [NOTES_FILE]: '{ truncated',
        [NOTES_BAK]: serialized('previous'),
      });

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('recovered');
      expect(report.document.notes[0].text).toBe('previous');
      expect(report.keptAside).toEqual([`notes.corrupt-${STAMP}.json`]);
      expect(ops.files.get(`notes.corrupt-${STAMP}.json`)).toBe('{ truncated');
      expect(textOf(ops.files.get(NOTES_FILE))).toBe('previous');
    });

    it('prefers a valid notes.json over a truncated temp file and keeps the temp file aside', async () => {
      const ops = makeOps({
        [NOTES_FILE]: serialized('main'),
        [NOTES_TMP]: '{"app":',
      });

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('loaded');
      expect(report.document.notes[0].text).toBe('main');
      expect(report.keptAside).toEqual([`notes.corrupt-${STAMP}.tmp.json`]);
      expect(ops.files.has(NOTES_TMP)).toBe(false);
    });

    it('starts empty and keeps every unreadable file when none can be parsed', async () => {
      const ops = makeOps({
        [NOTES_FILE]: 'not json',
        [NOTES_BAK]: '[]',
      });

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('unreadable');
      expect(report.document).toEqual(emptyDocument());
      expect(report.keptAside).toEqual([
        `notes.corrupt-${STAMP}.json`,
        `notes.corrupt-${STAMP}.bak.json`,
      ]);
      expect(ops.files.get(`notes.corrupt-${STAMP}.json`)).toBe('not json');
      expect(ops.files.get(`notes.corrupt-${STAMP}.bak.json`)).toBe('[]');
      expect(ops.files.has(NOTES_FILE)).toBe(false);
    });

    it('treats a file with an invalid entry as unreadable instead of dropping the entry', async () => {
      const withBadEntry = JSON.stringify({
        ...documentWith('good'),
        notes: [...documentWith('good').notes, { quoteUuid: 'nope', text: '' }],
      });
      const ops = makeOps({ [NOTES_FILE]: withBadEntry });

      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('unreadable');
      expect(ops.files.get(`notes.corrupt-${STAMP}.json`)).toBe(withBadEntry);
    });
  });

  describe(`NotesFileStore.save over ${backend}`, () => {
    it('writes notes.json and loads it back', async () => {
      const ops = makeOps();
      const store = createNotesFileStore(ops);

      await store.save(documentWith('hello'));
      const report = await createNotesFileStore(ops).load(NOW);

      expect(report.status).toBe('loaded');
      expect(report.document).toEqual(documentWith('hello'));
      expect(ops.files.has(NOTES_TMP)).toBe(false);
    });

    it('keeps the previous file as notes.json.bak on the next save', async () => {
      const ops = makeOps();
      const store = createNotesFileStore(ops);

      await store.save(documentWith('v1'));
      await store.save(documentWith('v2'));

      expect(textOf(ops.files.get(NOTES_FILE))).toBe('v2');
      expect(textOf(ops.files.get(NOTES_BAK))).toBe('v1');
    });

    it('applies queued saves in order', async () => {
      const ops = makeOps();
      const store = createNotesFileStore(ops);

      await Promise.all([
        store.save(documentWith('one')),
        store.save(documentWith('two')),
        store.save(documentWith('three')),
      ]);

      expect(textOf(ops.files.get(NOTES_FILE))).toBe('three');
    });

    it('keeps accepting saves after one fails', async () => {
      const ops = makeOps();
      const store = createNotesFileStore(ops);

      ops.failNext('write', NOTES_TMP);
      await expect(store.save(documentWith('lost'))).rejects.toThrow('injected write failure');
      await store.save(documentWith('kept'));

      expect(textOf(ops.files.get(NOTES_FILE))).toBe('kept');
    });

    const steps: [string, 'write' | 'exists' | 'move', string][] = [
      ['writing the temp file', 'write', NOTES_TMP],
      ['checking for the current file', 'exists', NOTES_FILE],
      ['moving the current file to .bak', 'move', NOTES_FILE],
      ['moving the temp file into place', 'move', NOTES_TMP],
    ];

    it.each(steps)(
      'a failure while %s still leaves the previous notes loadable',
      async (_label, operation, name) => {
        const ops = makeOps();
        const store = createNotesFileStore(ops);
        await store.save(documentWith('v1'));

        ops.failNext(operation, name);
        await expect(store.save(documentWith('v2'))).rejects.toThrow('injected');

        const report = await createNotesFileStore(ops).load(NOW);
        expect(['v1', 'v2']).toContain(report.document.notes[0].text);
      }
    );
  });
}
