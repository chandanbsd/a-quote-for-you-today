import { AppleFoundationModels } from '@react-native-ai/apple';
import fs from 'node:fs';
import path from 'node:path';

import { appleClassifier } from './apple-classifier';
import { buildSystemPrompt } from './model-text';

// The package's native module needs the app's native build, so a test gets a stand-in.
jest.mock('@react-native-ai/apple', () => ({
  AppleFoundationModels: { getModelInfo: jest.fn(), generateText: jest.fn() },
}));

// The error codes are plain constants in a file that needs no native code, so the
// test reads the real list: a code a later version adds is then covered without a change here.
const { AppleLLMErrorCodes } = jest.requireActual<{ AppleLLMErrorCodes: Record<string, string> }>(
  '@react-native-ai/apple/lib/commonjs/errors'
);

const getModelInfo = AppleFoundationModels.getModelInfo as jest.Mock;
const generateText = AppleFoundationModels.generateText as jest.Mock;

const THEMES = ['courage', 'happiness', 'hope'];

function reply(...parts: unknown[]) {
  return { content: parts };
}

function classify(request = 'Show me happy quotes', themes = THEMES) {
  return appleClassifier!.classify(request, themes);
}

beforeEach(() => {
  getModelInfo.mockReset().mockResolvedValue({ availability: 'available', supportsLocale: true });
  generateText.mockReset().mockResolvedValue(reply({ type: 'text', text: 'happiness' }));
});

describe('the Apple classifier on iOS', () => {
  it('is there to use', () => {
    expect(appleClassifier).not.toBeNull();
  });

  it('asks the on-device model whether it can answer, in the language of the device', async () => {
    await classify();

    // No locale: the module then uses the device's own.
    expect(getModelInfo).toHaveBeenCalledWith(undefined, 'system');
  });

  it('sends the instructions and the request as typed, to the on-device model', async () => {
    await classify('Show me happy quotes');

    expect(generateText).toHaveBeenCalledTimes(1);
    const [messages, options] = generateText.mock.calls[0];
    expect(messages).toEqual([
      { role: 'system', content: buildSystemPrompt(THEMES) },
      { role: 'user', content: 'Show me happy quotes' },
    ]);
    expect(options.providerOptions).toEqual({ model: 'system' });
  });

  it('asks for the same answer every time, and for no more than one word of it', async () => {
    await classify();

    const [, options] = generateText.mock.calls[0];
    expect(options.temperature).toBe(0);
    expect(options.maxTokens).toBeGreaterThan(0);
    expect(options.maxTokens).toBeLessThanOrEqual(32);
  });

  it('never names the model that runs on Apple servers, in either call', async () => {
    await classify();

    const calls = JSON.stringify([...getModelInfo.mock.calls, ...generateText.mock.calls]);
    expect(calls).not.toMatch(/private[-_ ]?cloud[-_ ]?compute/i);
  });

  it('cuts a very long request down before it is sent', async () => {
    await classify('x'.repeat(5000));

    const [messages] = generateText.mock.calls[0];
    expect(messages[1].content.length).toBeLessThanOrEqual(500);
    expect(messages[1].content.length).toBeGreaterThan(0);
  });
});

describe('the Apple classifier: what it answers', () => {
  it('the theme the model named', async () => {
    generateText.mockResolvedValue(reply({ type: 'text', text: 'Hope.' }));

    expect(await classify()).toBe('hope');
  });

  it('none, when the model says none', async () => {
    generateText.mockResolvedValue(reply({ type: 'text', text: 'none' }));

    expect(await classify("what's the weather")).toBe('none');
  });

  it('nothing, when the reply is not a theme from the list', async () => {
    generateText.mockResolvedValue(reply({ type: 'text', text: 'Here is a quote: To be or not to be.' }));

    expect(await classify()).toBeNull();
  });

  it('reads only the text of the reply, not its reasoning or tool calls', async () => {
    generateText.mockResolvedValue(
      reply(
        { type: 'reasoning', id: 'r', text: 'hope' },
        { type: 'tool-call', toolCallId: 't', toolName: 'x', input: '{}' },
        { type: 'text', text: 'courage' }
      )
    );

    expect(await classify()).toBe('courage');
  });

  it('nothing, when the reply has no text', async () => {
    generateText.mockResolvedValue(reply());

    expect(await classify()).toBeNull();
  });
});

describe('the Apple classifier: it cannot answer, so it says so and does not guess', () => {
  it.each(['deviceNotEligible', 'appleIntelligenceNotEnabled', 'modelNotReady', 'systemNotReady', 'missingEntitlement', 'unknown'])(
    'when the model reports %s',
    async (availability) => {
      getModelInfo.mockResolvedValue({ availability, supportsLocale: true });

      expect(await classify()).toBeNull();
      expect(generateText).not.toHaveBeenCalled();
    }
  );

  it('when the model does not know the language of the device', async () => {
    getModelInfo.mockResolvedValue({ availability: 'available', supportsLocale: false });

    expect(await classify()).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it.each([undefined, null, {}, { availability: 'available' }, 'available'])('when what the module reports is %j', async (info) => {
    getModelInfo.mockResolvedValue(info);

    expect(await classify()).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('when asking about the model fails, as it does before iOS 26', async () => {
    getModelInfo.mockRejectedValue(Object.assign(new Error('unsupported'), { code: 'UNSUPPORTED_OS' }));

    expect(await classify()).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('for every error code the package can return when it generates', async () => {
    // Guards the test itself: an empty list would pass without checking anything.
    expect(Object.values(AppleLLMErrorCodes).length).toBeGreaterThan(10);

    for (const code of Object.values(AppleLLMErrorCodes)) {
      generateText.mockRejectedValueOnce(Object.assign(new Error(code), { code }));

      expect({ code, answer: await classify() }).toEqual({ code, answer: null });
    }
  });

  it('when the module throws something that is not an error, or throws at once', async () => {
    generateText.mockRejectedValueOnce('GENERATION_ERROR');
    expect(await classify()).toBeNull();

    generateText.mockImplementationOnce(() => {
      throw new Error('not linked');
    });
    expect(await classify()).toBeNull();
  });

  it('for an empty request, and for an empty list of themes, without asking the model anything', async () => {
    expect(await classify('   ')).toBeNull();
    expect(await classify('Show me happy quotes', [])).toBeNull();

    expect(getModelInfo).not.toHaveBeenCalled();
    expect(generateText).not.toHaveBeenCalled();
  });
});

describe('on a platform that is not iOS', () => {
  it('there is no model classifier, and the native package is not imported', () => {
    // Metro leaves the `.ios.ts` file out of an Android or web bundle, so the module
    // that would fail to load there is never loaded. Jest runs as iOS and would pick
    // the iOS file, so the other one is named by its full file name.
    const other = jest.requireActual<{ appleClassifier: unknown }>('./apple-classifier.ts');

    expect(other.appleClassifier).toBeNull();
    expect(fs.readFileSync(path.join(__dirname, 'apple-classifier.ts'), 'utf8')).not.toContain('@react-native-ai/apple');
  });
});

describe('the sources of the chatbot', () => {
  /** The code of a file: its comments, which may explain why the other model is not used, are left out. */
  function codeOf(text: string): string {
    return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  }

  it('never name Private Cloud Compute in code, the model that runs on Apple servers', () => {
    const sources = fs.readdirSync(__dirname).filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
    expect(sources.length).toBeGreaterThan(5);

    for (const name of sources) {
      const code = codeOf(fs.readFileSync(path.join(__dirname, name), 'utf8'));
      expect({ name, names: /private[-_ ]?cloud[-_ ]?compute/i.test(code) }).toEqual({ name, names: false });
    }
  });

  it('can tell code from a comment: the check above does not fail for an explanation', () => {
    expect(codeOf("// Private Cloud Compute is never used\nconst a = 1; /* Private Cloud Compute */")).not.toMatch(/cloud/i);
    expect(codeOf("const model = 'private-cloud-compute';")).toMatch(/private-cloud-compute/);
  });
});
