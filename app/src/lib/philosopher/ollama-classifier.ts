import type { ThemeClassifier } from './classifier';
import { buildSystemPrompt, readModelAnswer } from './model-text';

/**
 * How long to wait for a model of one's own. A local model has to be loaded into memory
 * for its first answer, and one took 11 seconds for it in a trial, then under 1.1 seconds
 * for each answer after; the seam's own limit for the model on the device (6 seconds) would
 * have thrown that first answer away.
 */
export const OLLAMA_TIMEOUT_MS = 20000;

/** Listing the models is only the settings screen's convenience, so it does not wait long. */
const LIST_TIMEOUT_MS = 5000;

/** A longer request is cut here, as for the model on the device. */
const MAX_REQUEST_CHARS = 500;

/** One word, and a few tokens cover the longest theme or "none". */
const MAX_ANSWER_TOKENS = 16;

type Send = (url: string, init: RequestInit) => Promise<Response>;

/** `fetch` as it is when the call is made, so a test (or the app) can replace the global one. */
const defaultSend: Send = (url, init) => fetch(url, init);

/**
 * A `ThemeClassifier` that asks an Ollama server, through its own API (`/api/chat`), the
 * same question the on-device model is asked: one theme from the list, or none. `baseUrl` is
 * a server `parseOllamaAddress` accepted, which is this device or the person's own network,
 * so the request goes nowhere else. Every failure (not reachable, an error, a reply that is
 * not JSON or not a theme, a timeout) is `null`, which sends the chat to the keyword matcher.
 *
 * `think: false` is for models that reason before they answer: left on, such a model spends
 * the few tokens it is given on its reasoning and answers with nothing.
 */
export function createOllamaClassifier({
  baseUrl,
  model,
  fetchImpl,
}: {
  baseUrl: string;
  model: string;
  fetchImpl?: typeof fetch;
}): ThemeClassifier {
  const send: Send = fetchImpl ? (url, init) => fetchImpl(url, init) : defaultSend;

  return {
    timeoutMs: OLLAMA_TIMEOUT_MS,

    async classify(request, themes) {
      const message = request.trim().slice(0, MAX_REQUEST_CHARS);
      if (message === '' || themes.length === 0) return null;

      // Stops the request when the time is up, so a hung connection is not left open.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS);
      try {
        const response = await send(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            think: false,
            options: { temperature: 0, num_predict: MAX_ANSWER_TOKENS },
            messages: [
              { role: 'system', content: buildSystemPrompt(themes) },
              { role: 'user', content: message },
            ],
          }),
        });
        if (!response.ok) return null;
        const body = (await response.json()) as { message?: { content?: unknown } } | null;
        const content = body?.message?.content;
        return typeof content === 'string' ? readModelAnswer(content, themes) : null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/**
 * The models an Ollama server has, sorted, for the settings screen to offer, or `null`
 * when the server cannot be reached or answers with anything unexpected. Reads `/api/tags`.
 */
export async function listOllamaModels(baseUrl: string, fetchImpl?: typeof fetch): Promise<string[] | null> {
  const send: Send = fetchImpl ? (url, init) => fetchImpl(url, init) : defaultSend;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIST_TIMEOUT_MS);
  try {
    const response = await send(`${baseUrl}/api/tags`, { signal: controller.signal });
    if (!response.ok) return null;
    const body = (await response.json()) as { models?: unknown } | null;
    if (!Array.isArray(body?.models)) return null;
    const names = body.models
      .map((entry: unknown) => (entry as { name?: unknown } | null)?.name)
      .filter((name): name is string => typeof name === 'string');
    return names.sort();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
