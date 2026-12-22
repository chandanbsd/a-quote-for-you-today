import { classifyRequest, classifyRequestWith } from './classify-request';

// The real adapter needs the native module, so a test supplies the model's side. `mock`
// in the name is what lets Jest's factory below read the variable.
const mockModel: { current: { classify: jest.Mock } | null } = { current: null };

jest.mock('./apple-classifier', () => ({
  get appleClassifier() {
    return mockModel.current;
  },
}));

const THEMES = ['courage', 'happiness', 'hope'];

afterEach(() => {
  mockModel.current = null;
});

describe('classifyRequest', () => {
  it('uses the model when there is one and it answers', async () => {
    mockModel.current = { classify: jest.fn(async () => 'hope') };

    expect(await classifyRequest('I feel hopeless', THEMES)).toEqual({ theme: 'hope', by: 'model' });
    expect(mockModel.current.classify).toHaveBeenCalledWith('I feel hopeless', THEMES);
  });

  it('uses the keyword matcher when the model cannot answer', async () => {
    mockModel.current = { classify: jest.fn(async () => null) };

    expect(await classifyRequest('Show me happy quotes', THEMES)).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('uses the keyword matcher when there is no model on this platform', async () => {
    mockModel.current = null;

    expect(await classifyRequest('Show me happy quotes', THEMES)).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('finds no theme for a request about none of them', async () => {
    expect(await classifyRequest("what's the weather", THEMES)).toEqual({ theme: null, by: 'keyword' });
  });
});

describe('classifyRequestWith: the model the person chose', () => {
  const OLLAMA = { kind: 'ollama', baseUrl: 'http://192.168.1.20:8080', model: 'qwen3.5:4b' } as const;

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it("Apple's model: asks it, as the default does", async () => {
    mockModel.current = { classify: jest.fn(async () => 'hope') };

    expect(await classifyRequestWith({ kind: 'apple' })('I feel hopeless', THEMES)).toEqual({ theme: 'hope', by: 'model' });
  });

  it('keywords only: never asks the model on the device, and never the network', async () => {
    mockModel.current = { classify: jest.fn(async () => 'hope') };

    const result = await classifyRequestWith({ kind: 'keywords' })('Show me happy quotes', THEMES);

    expect(result).toEqual({ theme: 'happiness', by: 'keyword' });
    expect(mockModel.current.classify).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("a model of one's own: asks that server, and not the model on the device", async () => {
    mockModel.current = { classify: jest.fn(async () => 'courage') };
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ message: { content: 'hope' } }),
    });

    const result = await classifyRequestWith(OLLAMA)('I feel hopeless', THEMES);

    expect(result).toEqual({ theme: 'hope', by: 'model' });
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe('http://192.168.1.20:8080/api/chat');
    expect(mockModel.current.classify).not.toHaveBeenCalled();
  });

  it("a model of one's own that cannot be reached: the keyword matcher answers", async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new TypeError('Network request failed'));

    expect(await classifyRequestWith(OLLAMA)('Show me happy quotes', THEMES)).toEqual({ theme: 'happiness', by: 'keyword' });
  });

  it('the default is the same as choosing Apple', async () => {
    mockModel.current = { classify: jest.fn(async () => 'hope') };

    expect(await classifyRequest('x', THEMES)).toEqual(await classifyRequestWith({ kind: 'apple' })('x', THEMES));
  });
});
