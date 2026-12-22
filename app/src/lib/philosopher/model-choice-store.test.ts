import { DEFAULT_MODEL_CHOICE, type ModelChoice } from './model-choice';
import { createModelChoiceStore, type ChoiceFileOps } from './model-choice-store';

/** A file in memory, which can be made to fail. */
function memoryFile(initial: string | null = null) {
  const file = { text: initial, failRead: false, failWrite: false };
  const ops: ChoiceFileOps = {
    async read() {
      if (file.failRead) throw new Error('read failed');
      return file.text;
    },
    async write(text) {
      if (file.failWrite) throw new Error('write failed');
      file.text = text;
    },
  };
  return { file, ops };
}

const OLLAMA: ModelChoice = { kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'qwen3.5:4b' };

describe('the saved model choice', () => {
  it('is the default when nothing was saved', async () => {
    expect(await createModelChoiceStore(memoryFile(null).ops).load()).toEqual(DEFAULT_MODEL_CHOICE);
  });

  it('comes back as it was saved, for each kind', async () => {
    for (const choice of [{ kind: 'apple' }, { kind: 'keywords' }, OLLAMA] as ModelChoice[]) {
      const { ops } = memoryFile();
      const store = createModelChoiceStore(ops);

      await store.save(choice);

      expect(await store.load()).toEqual(choice);
    }
  });

  it('is the default when the file is not JSON, is empty, or holds something that is not a choice', async () => {
    for (const text of ['{not json', '', '[]', '{"kind":"openai"}', 'null']) {
      expect(await createModelChoiceStore(memoryFile(text).ops).load()).toEqual(DEFAULT_MODEL_CHOICE);
    }
  });

  it('is the default, and does not throw, when the file cannot be read', async () => {
    const { file, ops } = memoryFile(JSON.stringify(OLLAMA));
    file.failRead = true;

    expect(await createModelChoiceStore(ops).load()).toEqual(DEFAULT_MODEL_CHOICE);
  });

  it('writes only the choice, as JSON', async () => {
    const { file, ops } = memoryFile();

    await createModelChoiceStore(ops).save(OLLAMA);

    expect(JSON.parse(file.text!)).toEqual(OLLAMA);
  });

  it('says so when it cannot save, so the screen can tell the person', async () => {
    const { file, ops } = memoryFile();
    file.failWrite = true;

    await expect(createModelChoiceStore(ops).save(OLLAMA)).rejects.toThrow('write failed');
  });

  it('does not trust what was saved: an address that is no longer allowed is dropped', async () => {
    const stored = JSON.stringify({ kind: 'ollama', baseUrl: 'https://api.example.com', model: 'x' });

    expect(await createModelChoiceStore(memoryFile(stored).ops).load()).toEqual(DEFAULT_MODEL_CHOICE);
  });
});
