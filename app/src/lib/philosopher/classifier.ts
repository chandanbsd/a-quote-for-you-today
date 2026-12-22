import { matchTheme } from './keyword-matcher';

/**
 * Something that can read a request such as "Show me happy quotes" and pick one
 * of the library's themes for it. There are two: the on-device model (Apple's, on
 * iOS) and the keyword matcher, which needs no model. Both are small adapters
 * behind this one type, so the chat never knows which one answered, and a test can
 * stand in a fake for either (like an interface with two implementations in C#,
 * except that nothing has to declare that it implements it).
 */
export type ThemeClassifier = {
  /**
   * One of `themes`, the word `none` when the request is about none of them, or
   * `null` when this classifier cannot answer at all (no model on this device, a
   * language it does not know, a refusal). A classifier never throws.
   */
  classify(request: string, themes: string[]): Promise<string | null>;
  /**
   * How long the chat waits for this classifier before it uses the keyword matcher, when
   * it needs longer than `MODEL_TIMEOUT_MS`: a model of the person's own may have to be
   * loaded first.
   */
  timeoutMs?: number;
};

/** What the model says when the request is about none of the themes. */
const NONE = 'none';

/**
 * How long the chat waits for the model before it uses the keyword matcher. The
 * model is asked for one word, which should take a second or so once it is loaded,
 * and the first call after the app starts may take longer. This is a guess that no
 * device has measured yet: too short throws away good answers, too long makes a
 * person wait for a model that is not going to answer.
 */
export const MODEL_TIMEOUT_MS = 6000;

/** The theme picked, or `null` for "none of them", and which classifier gave the answer. */
export type Classification = { theme: string | null; by: 'model' | 'keyword' };

/** The keyword matcher as a classifier. It can always answer, so it says `none` and never `null`. */
export const keywordClassifier: ThemeClassifier = {
  async classify(request, themes) {
    return matchTheme(request, themes) ?? NONE;
  },
};

/**
 * Picks the theme a request is asking for: the model's answer when it gives one,
 * and the keyword matcher's when it cannot. Never throws, and never returns a theme
 * that is not in `themes`, whatever a classifier says.
 *
 * The model is not trusted. It is used only when it names a theme from the list. A
 * rejection, a throw, no answer, an answer that is not in the list, no answer in time
 * (`timeoutMs`, else the model's own `timeoutMs`, else `MODEL_TIMEOUT_MS`), and `none`
 * all mean "the model did not pick a theme", and the keyword matcher answers instead.
 * `none` is not final: a small model says it for requests that name a theme outright (one
 * did for "Show me happy quotes"), and the matcher answers only when a word of the request
 * names a theme, so it is safe to ask. (On a simulator the model fails every call, so the
 * matcher answers every request there.)
 */
export async function classify(
  request: string,
  themes: string[],
  classifiers: { model: ThemeClassifier | null; keyword: ThemeClassifier },
  timeoutMs?: number
): Promise<Classification> {
  // Nothing to choose from, so there is nothing to ask.
  if (themes.length === 0) return { theme: null, by: 'keyword' };

  if (classifiers.model) {
    const answer = await ask(classifiers.model, request, themes, timeoutMs ?? classifiers.model.timeoutMs ?? MODEL_TIMEOUT_MS);
    if (answer !== null && themes.includes(answer)) return { theme: answer, by: 'model' };
  }

  const answer = await ask(classifiers.keyword, request, themes, null);
  return { theme: answer !== null && themes.includes(answer) ? answer : null, by: 'keyword' };
}

/** One classifier's answer, or `null` when it threw, rejected, or took longer than `timeoutMs` (`null`: no limit). */
async function ask(
  classifier: ThemeClassifier,
  request: string,
  themes: string[],
  timeoutMs: number | null
): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // A classifier that throws before it returns a promise is caught by this `try` too.
    const answer = classifier.classify(request, themes);
    if (timeoutMs === null) return await answer;
    const timedOut = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    // Whichever settles first wins. The loser is not cancelled (a native call
    // cannot be), and its answer, when it comes, goes nowhere.
    return await Promise.race([answer, timedOut]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
