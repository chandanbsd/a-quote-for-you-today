import { newestFirst } from './library';
import { sameStem, wordsOf } from './keyword-matcher';

/**
 * Search over the quotes already in memory, by the words of a quote or by its
 * author. No model and no network: it runs on the phone over the library the chat
 * holds, so what a person types is never sent anywhere. Chosen over SQLite's
 * full-text search on purpose: the library is a few hundred quotes, and a search in
 * our API would receive every request.
 *
 * It finds quotes that contain the request's words. It does not understand them:
 * "I just lost my dad" has no word in common with a quote about grief, and finding
 * that quote is the model's job, or the owner's tags (`themes` is searched too).
 */
type Searchable = { id: number; text: string; author: string | null; published_on: string; themes?: string[] };

/**
 * Words that make a message a request and say nothing about what is wanted, so that
 * "Show me quotes about the woods please" searches for "woods" and nothing else.
 * Short on purpose; a word missing from it only costs a weaker match.
 */
const STOP_WORDS = new Set(
  (
    'the and are was were has have had not but for from with without into onto over under about above after before ' +
    'again all any can could did does doing done each few had her him his how its just let like may more most much ' +
    'must now off once only other our out own same she should some such than that their them then there these they ' +
    'this those too very what when where which while who whom why will would you your yours show shows showing give ' +
    'gives tell find want wants need needs looking look please quote quotes word words say says said something ' +
    'anything someone anyone today tonight tomorrow get got one'
  ).split(' ')
);

/** A word shorter than this is not searched for: it matches far too much, or nothing. */
const MIN_TERM_LENGTH = 3;

/** An author's name or a theme tag that matches counts for this many times a word of the text. */
const AUTHOR_WEIGHT = 2;
const THEME_WEIGHT = 2;

// BM25's usual constants: how fast a repeated word stops counting for more, and how much
// a long quote is held against a short one.
const K1 = 1.2;
const B = 0.75;

function countMatches(words: string[], term: string): number {
  let count = 0;
  for (const word of words) if (sameStem(word, term)) count++;
  return count;
}

/**
 * The quotes that best match `request`, best first, at most `limit`. The words of the
 * request (without the generic ones) are looked for in the text, the author's name and
 * the theme tags, with a form of a word counting as the word (`feather` finds `feathers`).
 * A quote must have at least half of the request's words, so "woods spaceship rocket" does
 * not find a quote that has only "woods". The score is BM25, the formula behind most full-text
 * search: a word that few quotes have counts for more than one that many have. Quotes that
 * score alike come newest first.
 */
export function searchQuotes<T extends Searchable>(quotes: T[], request: string, limit: number): T[] {
  const terms = [...new Set(wordsOf(request))].filter((word) => word.length >= MIN_TERM_LENGTH && !STOP_WORDS.has(word));
  if (terms.length === 0 || limit <= 0 || quotes.length === 0) return [];

  const documents = quotes.map((quote) => ({
    quote,
    text: wordsOf(quote.text),
    author: wordsOf(quote.author ?? ''),
    themes: (quote.themes ?? []).flatMap(wordsOf),
  }));
  const averageLength = Math.max(1, documents.reduce((sum, d) => sum + d.text.length, 0) / documents.length);

  // frequency[d][t]: how much term t counts in document d.
  const frequency = documents.map((d) =>
    terms.map(
      (term) =>
        countMatches(d.text, term) + AUTHOR_WEIGHT * countMatches(d.author, term) + THEME_WEIGHT * countMatches(d.themes, term)
    )
  );
  const documentsWithTerm = terms.map((_, t) => frequency.filter((row) => row[t] > 0).length);
  const neededTerms = Math.ceil(terms.length / 2);

  const scored: { quote: T; score: number }[] = [];
  documents.forEach((d, i) => {
    if (frequency[i].filter((f) => f > 0).length < neededTerms) return;
    let score = 0;
    terms.forEach((_, t) => {
      const f = frequency[i][t];
      if (f === 0) return;
      const idf = Math.log(1 + (quotes.length - documentsWithTerm[t] + 0.5) / (documentsWithTerm[t] + 0.5));
      score += (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * d.text.length) / averageLength));
    });
    scored.push({ quote: d.quote, score });
  });

  return scored
    .sort((a, b) => b.score - a.score || newestFirst(a.quote, b.quote))
    .slice(0, limit)
    .map((entry) => entry.quote);
}

/**
 * The author a request names, with all their quotes, newest first, or `null`. An
 * author is named by the last word of their name, so "Thoreau" finds Henry David
 * Thoreau; part of a word does not count. When the request names two authors, the one
 * named first wins.
 */
export function quotesByAuthor<T extends Searchable>(quotes: T[], request: string): { author: string; quotes: T[] } | null {
  const requestWords = wordsOf(request);
  let best: { author: string; position: number } | null = null;

  for (const author of new Set(quotes.map((quote) => quote.author).filter((name): name is string => !!name))) {
    const nameWords = wordsOf(author);
    const surname = nameWords[nameWords.length - 1];
    if (surname === undefined || surname.length < MIN_TERM_LENGTH) continue;
    const position = requestWords.indexOf(surname);
    if (position === -1) continue;
    if (best === null || position < best.position) best = { author, position };
  }
  if (best === null) return null;

  const named = best.author;
  return { author: named, quotes: quotes.filter((quote) => quote.author === named).sort(newestFirst) };
}
