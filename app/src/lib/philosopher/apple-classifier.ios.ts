import { AppleFoundationModels } from '@react-native-ai/apple';

import type { ThemeClassifier } from './classifier';
import { buildSystemPrompt, readModelAnswer } from './model-text';

/**
 * The model that runs on the device. The package also offers one that runs on
 * Apple's servers (Private Cloud Compute); this app never names it, so a request
 * can never leave the phone. The name is passed on every call, so a different
 * default in a later version of the package cannot move the app to the other model.
 */
const MODEL = 'system';

/** A longer request is cut here: the model is asked about a theme, not asked to read an essay. */
const MAX_REQUEST_CHARS = 500;

/** The answer is one word, and a few tokens cover the longest theme or "none". */
const MAX_ANSWER_TOKENS = 16;

/**
 * Whether the model can answer on this device right now. The module says so with
 * `availability`, and that is not enough on its own: on a simulator it reports
 * `available` and then fails every call, which is why a failure later is handled too.
 * A report that is not the shape expected counts as "no".
 */
async function modelIsReady(): Promise<boolean> {
  // No locale is passed: the module then uses the language of the device.
  const info = (await AppleFoundationModels.getModelInfo(undefined, MODEL)) as {
    availability?: unknown;
    supportsLocale?: unknown;
  } | null | undefined;
  return typeof info === 'object' && info !== null && info.availability === 'available' && info.supportsLocale === true;
}

/** The text parts of a reply, joined. Reasoning and tool calls are not part of the answer. */
function textOf(reply: { content: { type: string; text?: string }[] }): string {
  let text = '';
  for (const part of reply.content) {
    if (part.type === 'text' && typeof part.text === 'string') text += part.text;
  }
  return text;
}

/**
 * Apple's on-device model as a `ThemeClassifier`. It asks the model for one word,
 * checks the word against the themes, and answers `null` for every other outcome
 * (no Apple Intelligence on this device, a language the model does not know, an error
 * of any code, a refusal, a reply that is not a theme). `null` is how the chat knows
 * to use the keyword matcher, so nothing in here throws.
 */
export const appleClassifier: ThemeClassifier | null = {
  async classify(request, themes) {
    const message = request.trim().slice(0, MAX_REQUEST_CHARS);
    if (message === '' || themes.length === 0) return null;

    try {
      if (!(await modelIsReady())) return null;
      const reply = await AppleFoundationModels.generateText(
        [
          { role: 'system', content: buildSystemPrompt(themes) },
          { role: 'user', content: message },
        ],
        // Temperature 0 for the same answer to the same request, as far as the model allows.
        { temperature: 0, maxTokens: MAX_ANSWER_TOKENS, providerOptions: { model: MODEL } }
      );
      return readModelAnswer(textOf(reply), themes);
    } catch {
      // Every error code the package can return ends here (a test goes through all of them).
      return null;
    }
  },
};
