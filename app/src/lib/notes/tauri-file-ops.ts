import { BaseDirectory, exists, mkdir, readTextFile, rename, writeTextFile } from '@tauri-apps/plugin-fs';

import type { FileOps } from './notes-file-store';

// Under the app data folder, in a folder of its own, so the capability file can
// allow exactly this folder and nothing else of the user's disk.
const DIRECTORY = 'quote-notes';
const inAppData = { baseDir: BaseDirectory.AppData };

/**
 * `FileOps` over Tauri's file-system plugin, rooted at `<app data>/quote-notes`.
 * The store's safe-write order and recovery rules are unchanged; only the
 * calls that touch the disk are different from the phone's adapter.
 */
export function createTauriFileOps(): FileOps {
  const at = (name: string) => `${DIRECTORY}/${name}`;

  return {
    // The plugin rejects for a missing file, and the store needs `null`, so ask first.
    async read(name) {
      return (await exists(at(name), inAppData)) ? readTextFile(at(name), inAppData) : null;
    },

    // The first save of a fresh install has no folder yet. `recursive` also makes
    // a missing app data folder and does nothing when the folder exists.
    async write(name, content) {
      await mkdir(DIRECTORY, { ...inAppData, recursive: true });
      await writeTextFile(at(name), content, inAppData);
    },

    // `rename` replaces the destination and rejects when the source is missing,
    // which is the contract `FileOps.move` documents.
    async move(from, to) {
      await rename(at(from), at(to), {
        oldPathBaseDir: BaseDirectory.AppData,
        newPathBaseDir: BaseDirectory.AppData,
      });
    },

    async exists(name) {
      return exists(at(name), inAppData);
    },
  };
}
