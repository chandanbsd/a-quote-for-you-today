import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, stat, writeTextFile } from '@tauri-apps/plugin-fs';

import type { BackupDeps } from './notes-backup';

const JSON_FILTER = [{ name: 'Notes backup', extensions: ['json'] }];

/**
 * `BackupDeps` over the system Save and Open dialogs.
 *
 * The port was shaped by the phones' share sheet (write a cache file, then
 * share it). Keeping that shape means `exportNotes` and `importNotes` are
 * unchanged: `writeCacheFile` only remembers what to save, and `share` is
 * where the Save dialog opens and the file is written to the place the user
 * picked. A path chosen in either dialog becomes readable or writable for this
 * session only; the capability file does not grant it in advance.
 */
export function createTauriBackupDeps(): BackupDeps {
  let waiting: { name: string; content: string } | null = null;

  return {
    async writeCacheFile(name, content) {
      waiting = { name, content };
      return name;
    },

    async isShareAvailable() {
      return true;
    },

    async share(name) {
      if (waiting === null || waiting.name !== name) {
        throw new Error('There is no backup waiting to be saved.');
      }
      const { content } = waiting;

      const path = await save({ defaultPath: name, filters: JSON_FILTER });
      if (path === null) return;
      await writeTextFile(path, content);
    },

    async pickJsonFile() {
      const path = await open({ multiple: false, directory: false, filters: JSON_FILTER });
      if (path === null) return { canceled: true };

      const { size } = await stat(path);
      return { canceled: false, size, text: () => readTextFile(path) };
    },
  };
}
