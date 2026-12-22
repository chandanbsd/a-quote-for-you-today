import { File, Paths } from 'expo-file-system';

import { createModelChoiceStore, type ChoiceFileOps } from './model-choice-store';

const FILE_NAME = 'philosopher-model.json';

/**
 * The choice's file, in the app's documents folder next to the notes, through
 * `expo-file-system`. Thin on purpose, as `expo-file-ops.ts` is: the rules are in the
 * store, which a test runs against memory, and this is checked in the running app.
 */
function createExpoChoiceFileOps(): ChoiceFileOps {
  const file = () => new File(Paths.document, FILE_NAME);
  return {
    async read() {
      const target = file();
      return target.exists ? target.text() : null;
    },
    async write(text) {
      const target = file();
      target.create({ overwrite: true });
      target.write(text);
    },
  };
}

let store: ReturnType<typeof createModelChoiceStore> | undefined;

/** The one store of the app, made the first time it is asked for (so importing this file touches no file). */
export function modelChoiceStore() {
  store ??= createModelChoiceStore(createExpoChoiceFileOps());
  return store;
}
