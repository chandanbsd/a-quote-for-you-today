/**
 * The keyword matcher: the part of the chatbot that needs no model. It reads a
 * request such as "Show me happy quotes" and answers with one of the library's
 * themes (`happiness`), or `null` when the request is about none of them.
 *
 * It is the fallback for every way the on-device model can fail, and the answer
 * on a phone that has no model, so it is plain on purpose: a few rules a reader can
 * follow, and no list of themes of its own. The themes always come from the caller.
 */

/**
 * Words people use for a theme, which the theme's own name does not contain.
 * Each is used only when its theme is in the list the caller passes, so an alias
 * can never answer with a theme the library does not have. Short on purpose: the
 * model handles the long tail, and every entry here is a word to maintain.
 *
 * A list of `[alias, theme]` pairs, like a `List<(string, string)>` in C#: the
 * matcher walks it in order, so there is no lookup by key to get wrong.
 */
const ALIASES: ReadonlyArray<readonly [alias: string, theme: string]> = [
  ['sad', 'grief'],
  ['funny', 'humor'],
  ['brave', 'courage'],
];

/** How many letters two words must start with before they count as the same word. */
const MIN_SHARED_LETTERS = 4;

/**
 * The theme a request is asking for, or `null`. Case, punctuation and accents
 * do not matter. The rules, most specific first:
 *
 * 1. A theme of several words (`self-improvement`) matches when the request has
 *    those words together.
 * 2. Otherwise the request is read word by word, and the first word that names a
 *    theme wins, so "happy or love quotes" answers `happiness`. A word names a
 *    theme when it is the theme, shares its stem (`happy`, `happiness`), or is an
 *    alias of it (`sad` for `grief`).
 *
 * The theme comes back as the list wrote it, so the caller can look quotes up by it.
 */
export function matchTheme(request: string, themes: string[]): string | null {
  const requestWords = wordsOf(request);
  // Each theme as the list wrote it, next to its words in the form compared.
  const candidates = themes.map((theme) => ({ theme, words: wordsOf(theme) })).filter((c) => c.words.length > 0);
  if (requestWords.length === 0 || candidates.length === 0) return null;

  // Padded with a space each side so whole words are compared: "self improvement"
  // must not be found inside "myself improvements".
  const paddedRequest = ` ${requestWords.join(' ')} `;
  for (const { theme, words } of candidates) {
    if (words.length > 1 && paddedRequest.includes(` ${words.join(' ')} `)) return theme;
  }

  for (const word of requestWords) {
    for (const { theme, words } of candidates) {
      if (words.length === 1 && sameStem(word, words[0])) return theme;
    }
    for (const [alias, target] of ALIASES) {
      if (!sameStem(word, alias)) continue;
      const found = candidates.find((c) => c.words.join(' ') === target);
      if (found) return found.theme;
    }
  }
  return null;
}

/** Lower case, accents removed, anything but letters and digits as a space, split into words. */
export function wordsOf(text: string): string[] {
  return (
    text
      .toLowerCase()
      // NFD writes "é" as "e" plus a separate accent mark; the range then removes the marks.
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 0)
  );
}

/**
 * Whether two words are forms of one word: equal, or beginning with the same
 * letters (at least four) with at most one letter left over on the shorter one.
 * That joins `happy` and `happiness`, `hopeful` and `hope`, `philosophical` and
 * `philosophy`, and keeps `course` apart from `courage` and `wish` from `wisdom`.
 * It is loose on purpose (`peach` joins `peace`): a wrong guess shows quotes of
 * another theme, and the person can ask again.
 */
export function sameStem(a: string, b: string): boolean {
  if (a === b) return true;
  const shared = commonPrefixLength(a, b);
  const leftOver = Math.min(a.length, b.length) - shared;
  return shared >= MIN_SHARED_LETTERS && leftOver <= 1;
}

function commonPrefixLength(a: string, b: string): number {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length]) length++;
  return length;
}
