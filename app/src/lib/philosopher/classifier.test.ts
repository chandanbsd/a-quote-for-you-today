import { classify, keywordClassifier, MODEL_TIMEOUT_MS, type ThemeClassifier } from './classifier';

const THEMES = ['courage', 'happiness', 'hope'];

/** A classifier that answers as told, and remembers what it was asked. */
function answering(answer: string | null) {
  const classifier = { classify: jest.fn(async (_request: string, _themes: string[]) => answer) };
  return classifier satisfies ThemeClassifier;
}

function failing(error: Error = new Error('GENERATION_ERROR')) {
  return { classify: jest.fn(async () => Promise.reject(error)) } satisfies ThemeClassifier;
}

/** One that never answers, as a model that hangs. */
function hanging() {
  return { classify: jest.fn(() => new Promise<string | null>(() => {})) } satisfies ThemeClassifier;
}

describe('classify: the model answers', () => {
  it('uses the theme the model picked, and does not ask the keyword matcher', async () => {
    const model = answering('hope');
    const keyword = answering('courage');

    const result = await classify('I feel hopeless', THEMES, { model, keyword });

    expect(result).toEqual({ theme: 'hope', by: 'model' });
    expect(keyword.classify).not.toHaveBeenCalled();
  });

  it('asks the model the request as typed and the whole list of themes', async () => {
    const model = answering('hope');

    await classify('I feel hopeless', THEMES, { model, keyword: answering(null) });

    expect(model.classify).toHaveBeenCalledWith('I feel hopeless', THEMES);
  });

  it('does not take "none" as the last word: the keyword matcher is asked, and a theme it finds is used', async () => {
    const model = answering('none');
    const keyword = answering('happiness');

    const result = await classify('Show me happy quotes', THEMES, { model, keyword });

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
    expect(keyword.classify).toHaveBeenCalledTimes(1);
  });

  it('finds no theme when the model says "none" and the keyword matcher finds none either', async () => {
    const result = await classify('what is the weather', THEMES, { model: answering('none'), keyword: answering('none') });

    expect(result).toEqual({ theme: null, by: 'keyword' });
  });
});

describe('classify: the model cannot answer, so the keyword matcher does', () => {
  it('when the model has no answer (null)', async () => {
    const result = await classify('happy', THEMES, { model: answering(null), keyword: answering('happiness') });

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('when the model rejects, as GENERATION_ERROR does on a simulator', async () => {
    const result = await classify('happy', THEMES, { model: failing(), keyword: answering('happiness') });

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('when the model throws before it returns a promise', async () => {
    const model = {
      classify: jest.fn(() => {
        throw new Error('not linked');
      }),
    } satisfies ThemeClassifier;

    const result = await classify('happy', THEMES, { model, keyword: answering('happiness') });

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('when the model names a theme that is not in the list', async () => {
    const result = await classify('happy', THEMES, { model: answering('joy'), keyword: answering('happiness') });

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('when the model spells a theme differently: the list decides, not the model', async () => {
    const result = await classify('happy', THEMES, { model: answering('Happiness'), keyword: answering('happiness') });

    expect(result.by).toBe('keyword');
  });

  it('when there is no model on this device', async () => {
    const result = await classify('happy', THEMES, { model: null, keyword: answering('happiness') });

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  describe('when the model takes too long', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it(`gives up after ${MODEL_TIMEOUT_MS} ms and uses the keyword matcher`, async () => {
      const pending = classify('happy', THEMES, { model: hanging(), keyword: answering('happiness') });

      await jest.advanceTimersByTimeAsync(MODEL_TIMEOUT_MS);

      expect(await pending).toEqual({ theme: 'happiness', by: 'keyword' });
    });

    it('waits until then: a model that answers just in time is used', async () => {
      let answer!: (theme: string) => void;
      const model = {
        classify: jest.fn(() => new Promise<string | null>((resolve) => (answer = resolve))),
      } satisfies ThemeClassifier;
      const pending = classify('happy', THEMES, { model, keyword: answering('courage') });

      await jest.advanceTimersByTimeAsync(MODEL_TIMEOUT_MS - 1);
      answer('hope');

      expect(await pending).toEqual({ theme: 'hope', by: 'model' });
    });

    it('takes its time from the argument when one is given', async () => {
      const pending = classify('happy', THEMES, { model: hanging(), keyword: answering('happiness') }, 250);

      await jest.advanceTimersByTimeAsync(250);

      expect(await pending).toEqual({ theme: 'happiness', by: 'keyword' });
    });

    it('takes its time from the model when the model says how long it needs', async () => {
      const slow = { classify: jest.fn(() => new Promise<string | null>(() => {})), timeoutMs: 20000 } satisfies ThemeClassifier;
      const pending = classify('happy', THEMES, { model: slow, keyword: answering('happiness') });

      await jest.advanceTimersByTimeAsync(MODEL_TIMEOUT_MS);
      let settled = false;
      void pending.then(() => (settled = true));
      await jest.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);

      await jest.advanceTimersByTimeAsync(20000 - MODEL_TIMEOUT_MS);
      expect(await pending).toEqual({ theme: 'happiness', by: 'keyword' });
    });

    it('prefers the argument to the time the model asks for', async () => {
      const slow = { classify: jest.fn(() => new Promise<string | null>(() => {})), timeoutMs: 20000 } satisfies ThemeClassifier;
      const pending = classify('happy', THEMES, { model: slow, keyword: answering('happiness') }, 250);

      await jest.advanceTimersByTimeAsync(250);

      expect(await pending).toEqual({ theme: 'happiness', by: 'keyword' });
    });

    it('leaves no timer running once the model has answered', async () => {
      await classify('happy', THEMES, { model: answering('hope'), keyword: answering(null) });

      expect(jest.getTimerCount()).toBe(0);
    });

    it('ignores the answer of a model that comes after it was given up on', async () => {
      let answer!: (theme: string) => void;
      const model = {
        classify: jest.fn(() => new Promise<string | null>((resolve) => (answer = resolve))),
      } satisfies ThemeClassifier;
      const pending = classify('happy', THEMES, { model, keyword: answering('happiness') });
      await jest.advanceTimersByTimeAsync(MODEL_TIMEOUT_MS);

      answer('hope');

      expect(await pending).toEqual({ theme: 'happiness', by: 'keyword' });
    });
  });
});

describe('classify: the keyword matcher has the last word', () => {
  it.each([
    ['says "none"', 'none'],
    ['has no answer', null],
    ['names a theme that is not in the list', 'joy'],
  ])('no theme when it %s', async (_what, answer) => {
    const result = await classify('x', THEMES, { model: null, keyword: answering(answer) });

    expect(result).toEqual({ theme: null, by: 'keyword' });
  });

  it('no theme when it rejects, and the call still does not throw', async () => {
    const result = await classify('x', THEMES, { model: null, keyword: failing() });

    expect(result).toEqual({ theme: null, by: 'keyword' });
  });
});

describe('classify: an empty library', () => {
  it('has no theme to pick, and asks nobody', async () => {
    const model = answering('hope');
    const keyword = answering('hope');

    const result = await classify('happy', [], { model, keyword });

    expect(result).toEqual({ theme: null, by: 'keyword' });
    expect(model.classify).not.toHaveBeenCalled();
    expect(keyword.classify).not.toHaveBeenCalled();
  });
});

describe('keywordClassifier', () => {
  it('answers with the theme the request names', async () => {
    expect(await keywordClassifier.classify('Show me happy quotes', THEMES)).toBe('happiness');
  });

  it('answers "none" when the request names no theme, because it can always answer', async () => {
    expect(await keywordClassifier.classify("what's the weather", THEMES)).toBe('none');
  });
});
