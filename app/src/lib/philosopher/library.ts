/**
 * What these functions need to know about a quote. Spelled out here, instead of
 * importing the app's `HistoryItem`, so `lib/` keeps importing nothing from the
 * rest of the app (as `merge-history.ts` does); `HistoryItem` fits it, and the
 * functions hand back the caller's own quotes, not copies of a smaller shape.
 */
type Quote = { id: number; published_on: string; themes?: string[] };

/**
 * The themes the library has, each once, sorted. This list is what the chatbot
 * may choose from: it is built from the quotes the owner tagged, never written in
 * code, so a theme nobody tagged can never be offered.
 *
 * `themes` is missing on a quote when the API predates themes, and `[]` when the
 * quote has none; both add nothing here.
 */
export function themesInLibrary(quotes: Quote[]): string[] {
  // A Set keeps each word once, like `HashSet<string>` in C#.
  const themes = new Set<string>();
  for (const quote of quotes) {
    for (const theme of quote.themes ?? []) themes.add(theme);
  }
  // Plain `sort()` compares by character code, the same on every device. The API
  // writes themes in lower case, so that is also alphabetical order.
  return [...themes].sort();
}

/**
 * The quotes that carry `theme`, newest first, at most `limit` of them. The
 * theme must match whole: `hope` does not find a quote tagged only `hopeful`.
 *
 * Two quotes on one date (the owner can schedule that) come out with the higher
 * `id` first, so the order never depends on the order the library was read in.
 */
export function quotesForTheme<T extends Quote>(quotes: T[], theme: string, limit: number): T[] {
  return quotes
    .filter((quote) => quote.themes?.includes(theme))
    .sort(newestFirst)
    .slice(0, Math.max(0, limit));
}

/** For `sort`: a negative number puts `a` first. ISO dates compare correctly as plain strings. */
export function newestFirst(a: Quote, b: Quote): number {
  if (a.published_on !== b.published_on) return a.published_on < b.published_on ? 1 : -1;
  return b.id - a.id;
}

/**
 * `held` with the quotes of `more` that it does not hold yet, after it. Used while
 * the library is read page by page: a page that repeats a quote (one the owner
 * rescheduled while the pages loaded) must not put it in twice.
 *
 * A quote already held keeps its copy. It is told apart by `id`, as `mergeNewestPage`
 * does; `id` is stable for the minutes one read takes, which is all that is asked of it.
 * Returns a new list and leaves `held` alone.
 */
export function addQuotes<T extends Quote>(held: T[], more: T[]): T[] {
  const ids = new Set(held.map((quote) => quote.id));
  const added: T[] = [];
  for (const quote of more) {
    if (ids.has(quote.id)) continue;
    ids.add(quote.id);
    added.push(quote);
  }
  return [...held, ...added];
}
