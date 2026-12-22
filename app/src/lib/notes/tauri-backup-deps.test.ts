import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, stat, writeTextFile } from '@tauri-apps/plugin-fs';

import { createTestRepository } from '@/test-utils/test-repository';

import { exportNotes, importNotes } from './notes-backup';
import type { QuoteRef } from './notes-core';
import { createTauriBackupDeps } from './tauri-backup-deps';

jest.mock('@tauri-apps/plugin-dialog', () => ({ open: jest.fn(), save: jest.fn() }));
jest.mock('@tauri-apps/plugin-fs', () => ({
  readTextFile: jest.fn(),
  stat: jest.fn(),
  writeTextFile: jest.fn(),
}));

const openMock = jest.mocked(open) as unknown as jest.Mock;
const saveMock = jest.mocked(save);
const readMock = jest.mocked(readTextFile);
const statMock = jest.mocked(stat);
const writeMock = jest.mocked(writeTextFile);

const QUOTE: QuoteRef = {
  uuid: '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10',
  text: 'The unexamined life is not worth living.',
  author: 'Socrates',
  publishedOn: '2026-09-05',
};

describe('createTauriBackupDeps', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('saving a backup', () => {
    it('opens the Save dialog with the backup name and a json filter, then writes where the user chose', async () => {
      saveMock.mockResolvedValue('/Users/me/Documents/my-quote-notes-2026-10-11.json');
      const deps = createTauriBackupDeps();

      const uri = await deps.writeCacheFile('my-quote-notes-2026-10-11.json', '{"notes":[]}');
      await deps.share(uri);

      expect(saveMock).toHaveBeenCalledWith({
        defaultPath: 'my-quote-notes-2026-10-11.json',
        filters: [{ name: 'Notes backup', extensions: ['json'] }],
      });
      expect(writeMock).toHaveBeenCalledWith(
        '/Users/me/Documents/my-quote-notes-2026-10-11.json',
        '{"notes":[]}'
      );
    });

    it('writes nothing when the user closes the Save dialog', async () => {
      saveMock.mockResolvedValue(null);
      const deps = createTauriBackupDeps();

      await deps.share(await deps.writeCacheFile('backup.json', '{}'));

      expect(writeMock).not.toHaveBeenCalled();
    });

    it('rejects when the chosen place cannot be written, so the caller can say so', async () => {
      saveMock.mockResolvedValue('/read-only/backup.json');
      writeMock.mockRejectedValue(new Error('permission denied'));
      const deps = createTauriBackupDeps();

      await expect(deps.share(await deps.writeCacheFile('backup.json', '{}'))).rejects.toThrow(
        'permission denied'
      );
    });

    it('is always available, since a window always has a Save dialog', async () => {
      await expect(createTauriBackupDeps().isShareAvailable()).resolves.toBe(true);
    });

    it('refuses to save before there is anything to save', async () => {
      await expect(createTauriBackupDeps().share('backup.json')).rejects.toThrow('waiting');
    });
  });

  describe('choosing a backup to import', () => {
    it('reports a closed Open dialog as canceled', async () => {
      openMock.mockResolvedValue(null);

      await expect(createTauriBackupDeps().pickJsonFile()).resolves.toEqual({ canceled: true });
    });

    it('asks for one json file and reads it lazily, after its size is known', async () => {
      openMock.mockResolvedValue('/Users/me/Downloads/backup.json');
      statMock.mockResolvedValue({ size: 42 } as Awaited<ReturnType<typeof stat>>);
      readMock.mockResolvedValue('{"notes":[]}');

      const picked = await createTauriBackupDeps().pickJsonFile();

      expect(openMock).toHaveBeenCalledWith({
        multiple: false,
        directory: false,
        filters: [{ name: 'Notes backup', extensions: ['json'] }],
      });
      expect(picked).toMatchObject({ canceled: false, size: 42 });
      expect(readMock).not.toHaveBeenCalled();
      if (picked.canceled) throw new Error('unreachable');
      await expect(picked.text()).resolves.toBe('{"notes":[]}');
      expect(readMock).toHaveBeenCalledWith('/Users/me/Downloads/backup.json');
    });
  });

  it('carries notes out through the Save dialog and back in through the Open dialog', async () => {
    const source = createTestRepository();
    await source.repository.load();
    source.repository.saveNote(QUOTE, 'A thought worth keeping');
    saveMock.mockResolvedValue('/Users/me/Documents/backup.json');

    const exported = await exportNotes(source.repository, createTauriBackupDeps());
    expect(exported.ok).toBe(true);
    const [, written] = writeMock.mock.calls[0];

    const target = createTestRepository();
    await target.repository.load();
    openMock.mockResolvedValue('/Users/me/Documents/backup.json');
    statMock.mockResolvedValue({ size: written.length } as Awaited<ReturnType<typeof stat>>);
    readMock.mockResolvedValue(written);

    const imported = await importNotes(target.repository, createTauriBackupDeps());

    expect(imported).toMatchObject({ ok: true, summary: { added: 1, updated: 0, unchanged: 0 } });
    expect(target.repository.getNote(QUOTE.uuid)?.text).toBe('A thought worth keeping');
  });
});
