import type { HistoryItem } from '@/types/quote';

import type { Classification } from './classifier';
import { quotesForTheme, themesInLibrary } from './library';
import {
  authorReply,
  failedReply,
  foundReply,
  loadingReply,
  noThemesReply,
  nothingFoundReply,
  searchFoundReply,
} from './persona';
import { quotesByAuthor, searchQuotes } from './text-search';

/** The most quotes one reply shows. The newest come first, and the reply says when there are more. */
export const MAX_QUOTES_SHOWN = 5;

/** What the chat needs to know about the library: whether it is read, and the quotes. */
export type Library = { status: 'loading' | 'ready' | 'error'; items: HistoryItem[] };

/** What the philosopher answers: a line, and the quotes under it (none, when there are none to show). */
export type Reply = { text: string; quotes: HistoryItem[] };

/**
 * The philosopher's answer to one request. All of the chat's decisions are here,
 * as one function of its inputs, tried in this order:
 *
 * 1. A library that is loading or failed gets a line that says so.
 * 2. An author the request names: their quotes (no model is asked: a name is not a mood).
 * 3. A theme: the classifier picks one of the themes the library really has, and the
 *    quotes that carry it are shown.
 * 4. Otherwise the words of the request are looked for in the quotes themselves.
 * 5. Otherwise a line that says nothing matched, and lists the themes (or, when no
 *    quote has a theme yet, that the quotes are not sorted).
 *
 * Never throws: a classifier that fails is the same as one that finds nothing.
 * `classify` is passed in, so the chat is tested without a model, and `turn` is the
 * number of times the philosopher has spoken, which varies the wording.
 */
export async function composeReply({
  request,
  library,
  classify,
  turn,
}: {
  request: string;
  library: Library;
  classify: (request: string, themes: string[]) => Promise<Classification>;
  turn: number;
}): Promise<Reply> {
  if (library.status === 'loading') return { text: loadingReply(), quotes: [] };
  if (library.status === 'error') return { text: failedReply(), quotes: [] };

  const byAuthor = quotesByAuthor(library.items, request);
  if (byAuthor !== null) {
    const shown = byAuthor.quotes.slice(0, MAX_QUOTES_SHOWN);
    return { text: authorReply(byAuthor.author, byAuthor.quotes.length, shown.length, turn), quotes: shown };
  }

  const themes = themesInLibrary(library.items);
  let theme: string | null = null;
  // With no themes there is nothing to pick from, and nobody is asked.
  if (themes.length > 0) {
    try {
      ({ theme } = await classify(request, themes));
    } catch {
      theme = null;
    }
  }

  // `Infinity` for "all of them": the reply says how many there are, and shows the first few.
  const carrying = theme === null ? [] : quotesForTheme(library.items, theme, Infinity);
  if (theme !== null && carrying.length > 0) {
    const shown = carrying.slice(0, MAX_QUOTES_SHOWN);
    return { text: foundReply(theme, carrying.length, shown.length, turn), quotes: shown };
  }

  const found = searchQuotes(library.items, request, Infinity);
  if (found.length > 0) {
    const shown = found.slice(0, MAX_QUOTES_SHOWN);
    return { text: searchFoundReply(found.length, shown.length, turn), quotes: shown };
  }

  return { text: themes.length === 0 ? noThemesReply() : nothingFoundReply(themes, turn), quotes: [] };
}
