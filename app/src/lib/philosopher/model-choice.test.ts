import { DEFAULT_MODEL_CHOICE, describeModelChoice, parseModelChoice, parseOllamaAddress } from './model-choice';

function accepted(input: string): string | null {
  const result = parseOllamaAddress(input);
  return result.ok ? result.baseUrl : null;
}

describe('parseOllamaAddress: where a model of one\'s own may be', () => {
  it.each([
    ['localhost', 'http://localhost:11434'],
    ['localhost:8080', 'http://localhost:8080'],
    ['LOCALHOST', 'http://localhost:11434'],
    ['127.0.0.1', 'http://127.0.0.1:11434'],
    ['http://127.0.0.1:11434', 'http://127.0.0.1:11434'],
    ['[::1]:11434', 'http://[::1]:11434'],
    ['macbook.local', 'http://macbook.local:11434'],
    ['macbook', 'http://macbook:11434'],
    ['https://macbook.local:11434', 'https://macbook.local:11434'],
  ])('%s is this device or a name on the network', (input, baseUrl) => {
    expect(accepted(input)).toBe(baseUrl);
  });

  it.each(['10.0.0.5', '10.255.255.255', '172.16.5.1', '172.31.255.255', '192.168.1.20', '169.254.1.1', '100.64.0.1', '100.127.255.255'])(
    '%s is a private address',
    (host) => {
      expect(accepted(host)).toBe(`http://${host}:11434`);
    }
  );

  it.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '192.169.1.1', '100.63.255.255', '100.128.0.1', '11.0.0.1', '0.0.0.0'])(
    '%s is not a private address',
    (host) => {
      expect(accepted(host)).toBeNull();
    }
  );

  it.each(['example.com', 'ollama.com', 'my.company.com', 'api.openai.com', '192.168.1', '999.1.1.1', '2130706433', '[2001:db8::1]'])(
    '%s is not on this device or this network',
    (host) => {
      const result = parseOllamaAddress(host);

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toMatch(/own network|this device/i);
    }
  );

  it('keeps https, and refuses every other scheme', () => {
    expect(accepted('https://localhost')).toBe('https://localhost:11434');
    expect(accepted('ftp://localhost')).toBeNull();
    expect(accepted('file:///etc/passwd')).toBeNull();
  });

  it('refuses an address that carries a password', () => {
    expect(accepted('http://user:secret@localhost:11434')).toBeNull();
  });

  it('keeps only the server, and drops a path the person pasted', () => {
    expect(accepted('http://localhost:11434/api/chat?x=1#top')).toBe('http://localhost:11434');
  });

  it('refuses a port that is not a port', () => {
    expect(accepted('localhost:99999')).toBeNull();
    expect(accepted('localhost:abc')).toBeNull();
    expect(accepted('localhost:0')).toBeNull();
  });

  it('says what to enter when there is nothing', () => {
    for (const input of ['', '   ']) {
      const result = parseOllamaAddress(input);

      expect(result.ok).toBe(false);
    }
  });

  it('trims the address', () => {
    expect(accepted('  localhost  ')).toBe('http://localhost:11434');
  });
});

describe('parseModelChoice', () => {
  it('reads each kind of choice', () => {
    expect(parseModelChoice({ kind: 'apple' })).toEqual({ kind: 'apple' });
    expect(parseModelChoice({ kind: 'keywords' })).toEqual({ kind: 'keywords' });
    expect(parseModelChoice({ kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'qwen3.5:4b' })).toEqual({
      kind: 'ollama',
      baseUrl: 'http://localhost:11434',
      model: 'qwen3.5:4b',
    });
  });

  it('writes the address the way parseOllamaAddress does, and trims the model name', () => {
    expect(parseModelChoice({ kind: 'ollama', baseUrl: 'MacBook.local', model: '  llama3.2  ' })).toEqual({
      kind: 'ollama',
      baseUrl: 'http://macbook.local:11434',
      model: 'llama3.2',
    });
  });

  it('keeps nothing but what a choice has', () => {
    expect(parseModelChoice({ kind: 'apple', extra: 1 })).toEqual({ kind: 'apple' });
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['text', 'apple'],
    ['a number', 3],
    ['a list', ['apple']],
    ['an empty object', {}],
    ['an unknown kind', { kind: 'openai' }],
    ['an ollama choice with no address', { kind: 'ollama', model: 'x' }],
    ['an ollama choice with no model', { kind: 'ollama', baseUrl: 'localhost' }],
    ['an ollama choice with an empty model', { kind: 'ollama', baseUrl: 'localhost', model: '   ' }],
    ['an ollama choice with a model that is not text', { kind: 'ollama', baseUrl: 'localhost', model: 5 }],
    ['an ollama choice with an address that is not text', { kind: 'ollama', baseUrl: 5, model: 'x' }],
    ['an ollama choice with a public address', { kind: 'ollama', baseUrl: 'https://api.example.com', model: 'x' }],
    ['an ollama choice with a model name that is far too long', { kind: 'ollama', baseUrl: 'localhost', model: 'x'.repeat(500) }],
  ])('falls back to the default for %s, whatever a file or an old version held', (_what, value) => {
    expect(parseModelChoice(value)).toEqual(DEFAULT_MODEL_CHOICE);
  });
});

describe('describeModelChoice', () => {
  it('says in a few words which model answers, for the screen to show', () => {
    expect(describeModelChoice({ kind: 'apple' })).toBe('Apple, on this device');
    expect(describeModelChoice({ kind: 'keywords' })).toBe('Keywords only');
    expect(describeModelChoice({ kind: 'ollama', baseUrl: 'http://localhost:11434', model: 'qwen3.5:4b' })).toBe('qwen3.5:4b');
  });
});
