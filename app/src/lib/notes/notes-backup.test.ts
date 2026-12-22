import { createTestRepository } from '@/test-utils/test-repository';

import { NOTES_APP_ID, type MergeCounts, type QuoteRef } from './notes-core';
import { NOTES_TMP } from './notes-file-store';
import {
  MAX_IMPORT_BYTES,
  describeExportFailure,
  describeImportFailure,
  exportFileName,
  exportNotes,
  formatImportSummary,
  importNotes,
  type BackupDeps,
  type ImportFailure,
} from './notes-backup';

const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

function fakeDeps(overrides: Partial<BackupDeps> = {}) {
  const written: { name: string; content: string }[] = [];
  const shared: string[] = [];
  const deps: BackupDeps = {
    writeCacheFile: async (name, content) => {
      written.push({ name, content });
      return `file:///cache/${name}`;
    },
    isShareAvailable: async () => true,
    share: async (uri) => {
      shared.push(uri);
    },
    pickJsonFile: async () => ({ canceled: true }),
    ...overrides,
  };
  return { deps, written, shared };
}

function picked(text: string, size = text.length) {
  return { canceled: false as const, size, text: async () => text };
}

function backupFile(notes: unknown[]) {
  return JSON.stringify({ app: NOTES_APP_ID, schemaVersion: 1, notes });
}

const VALID_NOTE = {
  quoteUuid: QUOTE.uuid,
  text: 'from the backup',
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-01T09:00:00.000Z',
  quote: { text: QUOTE.text, author: 'Socrates', publishedOn: '2026-09-05' },
};

describe('exportFileName', () => {
  it('uses the UTC date of the export', () => {
    expect(exportFileName(new Date('2026-10-11T23:59:00.000Z'))).toBe('my-quote-notes-2026-10-11.json');
  });
});

describe('exportNotes', () => {
  it('refuses when there are no notes, without writing or sharing anything', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    const { deps, written, shared } = fakeDeps();

    const outcome = await exportNotes(repository, deps);

    expect(outcome).toEqual({ ok: false, reason: 'empty' });
    expect(written).toEqual([]);
    expect(shared).toEqual([]);
  });

  it('refuses when the share sheet is unavailable, without writing anything', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'a thought');
    const { deps, written } = fakeDeps({ isShareAvailable: async () => false });

    const outcome = await exportNotes(repository, deps);

    expect(outcome).toEqual({ ok: false, reason: 'share-unavailable' });
    expect(written).toEqual([]);
  });

  it('includes edits that have not been written to disk yet, and shares a pretty-printed JSON file', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    repository.saveNote(QUOTE, 'typed a moment ago');
    const { deps, written, shared } = fakeDeps();

    const outcome = await exportNotes(repository, deps);

    expect(outcome).toEqual({ ok: true, fileName: 'my-quote-notes-2026-10-11.json' });
    expect(written).toHaveLength(1);
    expect(written[0].name).toBe('my-quote-notes-2026-10-11.json');
    expect(written[0].content.startsWith('{\n  "app": "my-quote-for-you-today"')).toBe(true);
    const parsed = JSON.parse(written[0].content);
    expect(parsed.exportedAt).toBe('2026-10-11T09:00:00.000Z');
    expect(parsed.notes[0].text).toBe('typed a moment ago');
    expect(shared).toEqual(['file:///cache/my-quote-notes-2026-10-11.json']);
  });
});

describe('importNotes', () => {
  it('reports a canceled picker', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    const { deps } = fakeDeps();

    expect(await importNotes(repository, deps)).toEqual({ ok: false, reason: 'canceled' });
  });

  it('refuses a file over the size limit without reading it', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    const text = jest.fn(async () => '{}');
    const { deps } = fakeDeps({
      pickJsonFile: async () => ({ canceled: false, size: MAX_IMPORT_BYTES + 1, text }),
    });

    expect(await importNotes(repository, deps)).toEqual({ ok: false, reason: 'too-large' });
    expect(text).not.toHaveBeenCalled();
  });

  it('reports a file that cannot be read', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    const { deps } = fakeDeps({
      pickJsonFile: async () => ({
        canceled: false,
        size: 10,
        text: async () => {
          throw new Error('permission denied');
        },
      }),
    });

    expect(await importNotes(repository, deps)).toEqual({ ok: false, reason: 'unreadable-file' });
  });

  it.each([
    ['text that is not JSON', '{nope', 'not-json'],
    ['a file from another app', JSON.stringify({ app: 'other', schemaVersion: 1, notes: [] }), 'wrong-app'],
    [
      'a backup from a newer app version',
      JSON.stringify({ app: NOTES_APP_ID, schemaVersion: 2, notes: [] }),
      'newer-version',
    ],
  ])('refuses %s', async (_label, content, reason) => {
    const { repository } = createTestRepository();
    await repository.load();
    const { deps } = fakeDeps({ pickJsonFile: async () => picked(content) });

    expect(await importNotes(repository, deps)).toEqual({ ok: false, reason });
    expect(repository.listNotes()).toEqual([]);
  });

  it('merges a valid file and reports added, updated, unchanged and skipped counts', async () => {
    const { repository } = createTestRepository();
    await repository.load();
    const { deps } = fakeDeps({
      pickJsonFile: async () => picked(backupFile([VALID_NOTE, { quoteUuid: 'nope', text: '' }])),
    });

    const outcome = await importNotes(repository, deps);

    expect(outcome).toEqual({
      ok: true,
      summary: { added: 1, updated: 0, unchanged: 0, skipped: 1 },
    });
    expect(repository.getNote(QUOTE.uuid)?.text).toBe('from the backup');
  });

  it('reports a save failure and leaves the notes untouched', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();
    ops.failNext('write', NOTES_TMP);
    const { deps } = fakeDeps({ pickJsonFile: async () => picked(backupFile([VALID_NOTE])) });

    expect(await importNotes(repository, deps)).toEqual({ ok: false, reason: 'save-failed' });
    expect(repository.listNotes()).toEqual([]);
  });
});

describe('messages', () => {
  const failures: ImportFailure[] = [
    'not-json',
    'not-an-object',
    'wrong-app',
    'bad-version',
    'newer-version',
    'bad-notes',
    'invalid-entry',
    'too-large',
    'unreadable-file',
    'save-failed',
  ];

  it.each(failures)('has a plain-language message for the import failure %s', (reason) => {
    expect(describeImportFailure(reason).length).toBeGreaterThan(10);
  });

  it('tells the user to update the app for a newer backup', () => {
    expect(describeImportFailure('newer-version')).toContain('newer version of the app');
  });

  it('describes both export failures', () => {
    expect(describeExportFailure('empty')).toBe("You don't have any notes to export yet.");
    expect(describeExportFailure('share-unavailable')).toBe(
      "Sharing isn't available on this device."
    );
  });

  it('formats the import summary', () => {
    const counts: MergeCounts = { added: 3, updated: 1, unchanged: 2, skipped: 1 };
    expect(formatImportSummary(counts)).toBe('3 added · 1 updated · 2 unchanged · 1 skipped');
  });
});
