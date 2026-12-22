import { act, renderHook, waitFor } from '@testing-library/react-native';

import { DEFAULT_MODEL_CHOICE, type ModelChoice } from '@/lib/philosopher/model-choice';

import { useModelChoice } from './use-model-choice';

const OLLAMA: ModelChoice = { kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'qwen3.5:4b' };

function fakeStore(saved: ModelChoice = DEFAULT_MODEL_CHOICE) {
  return {
    load: jest.fn(async () => saved),
    save: jest.fn(async (_choice: ModelChoice) => {}),
  };
}

describe('useModelChoice', () => {
  it('is the default until the saved choice has been read, and is loaded after', async () => {
    let finish!: (choice: ModelChoice) => void;
    const store = {
      load: jest.fn(() => new Promise<ModelChoice>((resolve) => (finish = resolve))),
      save: jest.fn(async (_choice: ModelChoice) => {}),
    };

    const { result } = await renderHook(() => useModelChoice(store));

    expect(result.current.choice).toEqual(DEFAULT_MODEL_CHOICE);
    expect(result.current.loaded).toBe(false);

    await act(async () => {
      finish(OLLAMA);
    });

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.choice).toEqual(OLLAMA);
  });

  it('changes at once when a choice is made, and saves it', async () => {
    const store = fakeStore();
    const { result } = await renderHook(() => useModelChoice(store));
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => {
      result.current.setChoice(OLLAMA);
    });

    expect(result.current.choice).toEqual(OLLAMA);
    expect(store.save).toHaveBeenCalledWith(OLLAMA);
  });

  it('keeps a choice made before the saved one was read, instead of overwriting it', async () => {
    let finish!: (choice: ModelChoice) => void;
    const store = {
      load: jest.fn(() => new Promise<ModelChoice>((resolve) => (finish = resolve))),
      save: jest.fn(async (_choice: ModelChoice) => {}),
    };
    const { result } = await renderHook(() => useModelChoice(store));

    await act(async () => {
      result.current.setChoice({ kind: 'keywords' });
    });
    await act(async () => {
      finish(OLLAMA);
    });

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.choice).toEqual({ kind: 'keywords' });
  });

  it('says when the choice could not be saved, keeps it for now, and forgets the failure at the next choice', async () => {
    const store = fakeStore();
    store.save.mockRejectedValueOnce(new Error('disk full'));
    const { result } = await renderHook(() => useModelChoice(store));
    await waitFor(() => expect(result.current.loaded).toBe(true));

    await act(async () => {
      result.current.setChoice(OLLAMA);
    });

    await waitFor(() => expect(result.current.saveFailed).toBe(true));
    expect(result.current.choice).toEqual(OLLAMA);

    await act(async () => {
      result.current.setChoice({ kind: 'keywords' });
    });
    await waitFor(() => expect(result.current.saveFailed).toBe(false));
  });
});
