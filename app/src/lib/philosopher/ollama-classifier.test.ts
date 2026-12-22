import { buildSystemPrompt } from './model-text';
import { createOllamaClassifier, listOllamaModels, OLLAMA_TIMEOUT_MS } from './ollama-classifier';

const THEMES = ['courage', 'happiness', 'hope'];
const BASE = 'http://localhost:11434';

function replying(content: unknown, init: { ok?: boolean; status?: number } = {}) {
  return jest.fn(async (_url: string, _init?: RequestInit) => ({
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: async () => ({ message: { role: 'assistant', content } }),
  })) as unknown as jest.MockedFunction<typeof fetch>;
}

function classifier(fetchImpl: typeof fetch) {
  return createOllamaClassifier({ baseUrl: BASE, model: 'qwen3.5:4b', fetchImpl });
}

describe('the Ollama classifier: what it asks', () => {
  it('posts the instructions and the request, as typed, to the server and model it was made for', async () => {
    const fetchImpl = replying('hope');

    await classifier(fetchImpl).classify('Show me happy quotes', THEMES);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`${BASE}/api/chat`);
    expect(init?.method).toBe('POST');
    const body = JSON.parse(init?.body as string);
    expect(body.model).toBe('qwen3.5:4b');
    expect(body.messages).toEqual([
      { role: 'system', content: buildSystemPrompt(THEMES) },
      { role: 'user', content: 'Show me happy quotes' },
    ]);
  });

  it('asks for one answer, once, without the model thinking aloud first, and for the same answer every time', async () => {
    const fetchImpl = replying('hope');

    await classifier(fetchImpl).classify('x', THEMES);

    const body = JSON.parse(fetchImpl.mock.calls[0][1]?.body as string);
    expect(body.stream).toBe(false);
    expect(body.think).toBe(false);
    expect(body.options.temperature).toBe(0);
    expect(body.options.num_predict).toBeGreaterThan(0);
    expect(body.options.num_predict).toBeLessThanOrEqual(32);
  });

  it('cuts a very long request down, and sends nothing for an empty one or an empty list of themes', async () => {
    const fetchImpl = replying('hope');
    const ollama = classifier(fetchImpl);

    await ollama.classify('x'.repeat(5000), THEMES);
    const body = JSON.parse(fetchImpl.mock.calls[0][1]?.body as string);
    expect(body.messages[1].content.length).toBeLessThanOrEqual(500);

    expect(await ollama.classify('   ', THEMES)).toBeNull();
    expect(await ollama.classify('hope', [])).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('talks to nobody but the server it was made for', async () => {
    const fetchImpl = replying('hope');

    await createOllamaClassifier({ baseUrl: 'http://192.168.1.20:8080', model: 'm', fetchImpl }).classify('x', THEMES);

    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual(['http://192.168.1.20:8080/api/chat']);
  });
});

describe('the Ollama classifier: what it answers', () => {
  it('the theme the model named, as the list spells it', async () => {
    expect(await classifier(replying('Hope.')).classify('x', THEMES)).toBe('hope');
  });

  it('none, when the model says none', async () => {
    expect(await classifier(replying('none')).classify('x', THEMES)).toBe('none');
  });

  it('nothing for a reply that is not a theme, or not text', async () => {
    expect(await classifier(replying('Here is a quote for you.')).classify('x', THEMES)).toBeNull();
    expect(await classifier(replying(42)).classify('x', THEMES)).toBeNull();
    expect(await classifier(replying(undefined)).classify('x', THEMES)).toBeNull();
  });

  it('nothing when the server answers with an error', async () => {
    expect(await classifier(replying('hope', { ok: false, status: 404 })).classify('x', THEMES)).toBeNull();
  });

  it('nothing when the server cannot be reached', async () => {
    const down = jest.fn(async () => Promise.reject(new TypeError('Network request failed'))) as unknown as typeof fetch;

    expect(await classifier(down).classify('x', THEMES)).toBeNull();
  });

  it('nothing when the answer is not JSON, or has no message', async () => {
    const notJson = jest.fn(async () => ({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError('bad')) })) as unknown as typeof fetch;
    const noMessage = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })) as unknown as typeof fetch;

    expect(await classifier(notJson).classify('x', THEMES)).toBeNull();
    expect(await classifier(noMessage).classify('x', THEMES)).toBeNull();
  });
});

describe('the Ollama classifier: time', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('waits long enough for a model that has to be loaded first', () => {
    // A local model took 11 seconds for its first answer in a trial.
    expect(classifier(replying('hope')).timeoutMs).toBe(OLLAMA_TIMEOUT_MS);
    expect(OLLAMA_TIMEOUT_MS).toBeGreaterThanOrEqual(15000);
  });

  it('stops the request when the time is up, instead of leaving it open', async () => {
    let signal: AbortSignal | undefined;
    const hanging = jest.fn((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Promise(() => {});
    }) as unknown as typeof fetch;

    void classifier(hanging).classify('x', THEMES);
    await jest.advanceTimersByTimeAsync(OLLAMA_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
  });

  it('leaves no timer running once it has an answer', async () => {
    await classifier(replying('hope')).classify('x', THEMES);

    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('listOllamaModels', () => {
  function tags(body: unknown, ok = true) {
    return jest.fn(async (_url: string) => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as jest.MockedFunction<typeof fetch>;
  }

  it('lists the models the server has, sorted, from its tags', async () => {
    const fetchImpl = tags({ models: [{ name: 'qwen3.5:4b' }, { name: 'llama3.2:3b' }] });

    expect(await listOllamaModels(BASE, fetchImpl)).toEqual(['llama3.2:3b', 'qwen3.5:4b']);
    expect(fetchImpl.mock.calls[0][0]).toBe(`${BASE}/api/tags`);
  });

  it('is an empty list for a server with no models', async () => {
    expect(await listOllamaModels(BASE, tags({ models: [] }))).toEqual([]);
  });

  it('is null when the server cannot be reached, answers with an error, or answers with something else', async () => {
    const down = jest.fn(async () => Promise.reject(new TypeError('Network request failed'))) as unknown as typeof fetch;

    expect(await listOllamaModels(BASE, down)).toBeNull();
    expect(await listOllamaModels(BASE, tags({ models: [{ name: 'qwen3.5:4b' }] }, false))).toBeNull();
    expect(await listOllamaModels(BASE, tags({ models: 'none' }))).toBeNull();
    expect(await listOllamaModels(BASE, tags(null))).toBeNull();
  });

  it('skips an entry that has no name', async () => {
    expect(await listOllamaModels(BASE, tags({ models: [{ name: 'a' }, {}, { name: 5 }] }))).toEqual(['a']);
  });
});
