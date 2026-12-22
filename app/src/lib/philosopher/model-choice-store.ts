import { DEFAULT_MODEL_CHOICE, parseModelChoice, type ModelChoice } from './model-choice';

/** The one file the choice is kept in. The app gives it a real file; a test gives it memory. */
export type ChoiceFileOps = {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
};

/**
 * The saved model choice. It lives in a small file on the device, and nowhere else: it
 * holds the address of a server on the person's own network, which is theirs to keep.
 * Loading never fails: no file, an unreadable one and a bad one all give the default,
 * so a person is never locked out of the chat by a file. Saving can fail, and says so.
 */
export function createModelChoiceStore(ops: ChoiceFileOps) {
  return {
    async load(): Promise<ModelChoice> {
      try {
        const text = await ops.read();
        return text === null ? DEFAULT_MODEL_CHOICE : parseModelChoice(JSON.parse(text));
      } catch {
        return DEFAULT_MODEL_CHOICE;
      }
    },

    async save(choice: ModelChoice): Promise<void> {
      await ops.write(JSON.stringify(choice));
    },
  };
}
