import { Directory, File, Paths } from 'expo-file-system';

import type { FileOps } from './notes-file-store';

const DIRECTORY_NAME = 'quote-notes';

/** `FileOps` over `expo-file-system`, rooted at `<documents>/quote-notes`. */
export function createExpoFileOps(): FileOps {
  const directory = new Directory(Paths.document, DIRECTORY_NAME);
  const fileFor = (name: string) => new File(directory, name);

  return {
    async read(name) {
      const file = fileFor(name);
      return file.exists ? file.text() : null;
    },

    async write(name, content) {
      if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
      const file = fileFor(name);
      file.create({ overwrite: true });
      file.write(content);
    },

    async move(from, to) {
      await fileFor(from).move(fileFor(to), { overwrite: true });
    },

    async exists(name) {
      return fileFor(name).exists;
    },
  };
}
