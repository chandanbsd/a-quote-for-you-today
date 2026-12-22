import { emptyDocument, parseDocumentText, type NotesDocument } from './notes-core';

/**
 * The only file-system surface the store needs. Names are relative to the
 * notes directory. `move` overwrites the destination and rejects when the
 * source is missing.
 */
export type FileOps = {
  read(name: string): Promise<string | null>;
  write(name: string, content: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  exists(name: string): Promise<boolean>;
};

export const NOTES_FILE = 'notes.json';
export const NOTES_TMP = 'notes.json.tmp';
export const NOTES_BAK = 'notes.json.bak';

export type LoadStatus = 'empty' | 'loaded' | 'recovered' | 'unreadable';

export type LoadReport = {
  document: NotesDocument;
  status: LoadStatus;
  /** Names of unreadable files that were set aside (never deleted). */
  keptAside: string[];
};

export type NotesFileStore = {
  load(now: Date): Promise<LoadReport>;
  save(document: NotesDocument): Promise<void>;
};

function corruptName(name: string, stamp: string): string {
  const suffix = name === NOTES_TMP ? '.tmp' : name === NOTES_BAK ? '.bak' : '';
  return `notes.corrupt-${stamp}${suffix}.json`;
}

export function createNotesFileStore(ops: FileOps): NotesFileStore {
  let queue: Promise<void> = Promise.resolve();

  // The SDK does not promise an atomic move, so: write a temp file, keep the
  // previous file as .bak, then swap the temp file in. A crash at any step
  // leaves at least one file that load() can parse.
  async function writeSafely(document: NotesDocument): Promise<void> {
    await ops.write(NOTES_TMP, JSON.stringify(document, null, 2));
    if (await ops.exists(NOTES_FILE)) {
      await ops.move(NOTES_FILE, NOTES_BAK);
    }
    await ops.move(NOTES_TMP, NOTES_FILE);
  }

  return {
    save(document) {
      const run = queue.then(() => writeSafely(document));
      queue = run.catch(() => undefined);
      return run;
    },

    async load(now) {
      let loaded: { name: string; document: NotesDocument } | null = null;
      const unreadable: string[] = [];

      for (const name of [NOTES_FILE, NOTES_TMP, NOTES_BAK]) {
        let text: string | null;
        try {
          text = await ops.read(name);
        } catch {
          unreadable.push(name);
          continue;
        }
        if (text === null) continue;

        const parsed = parseDocumentText(text, { strict: true });
        if (!parsed.ok) {
          unreadable.push(name);
          continue;
        }
        if (loaded === null) loaded = { name, document: parsed.document };
      }

      const stamp = now.toISOString().replace(/[:.]/g, '-');
      const keptAside: string[] = [];
      for (const name of unreadable) {
        const target = corruptName(name, stamp);
        try {
          await ops.move(name, target);
          keptAside.push(target);
        } catch {
          // Leave it where it is; the next save may overwrite it, but loading must not fail.
        }
      }

      if (loaded !== null) {
        const status: LoadStatus = loaded.name === NOTES_FILE ? 'loaded' : 'recovered';
        if (status === 'recovered') {
          try {
            await writeSafely(loaded.document);
          } catch {
            // Repairing the main file is best effort. The notes are already in
            // hand and the copy they came from is untouched, so a failed repair
            // must not hide them (the app would start empty and its first save
            // would overwrite the only good copy). The next save rewrites it.
          }
        }
        return { document: loaded.document, status, keptAside };
      }

      return {
        document: emptyDocument(),
        status: unreadable.length > 0 ? 'unreadable' : 'empty',
        keptAside,
      };
    },
  };
}
