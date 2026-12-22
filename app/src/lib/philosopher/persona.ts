/**
 * What the Weeping Philosopher says. Every line is written here, by us: the model
 * only picks a theme and never writes a word the person reads (the owner may later
 * allow it, once a device shows that Apple's safety layer lets it answer about grief
 * and death; a refusal there would leave a sad person with nothing).
 *
 * Plain functions with no randomness. A line that has variants takes the `turn` (how
 * many times the philosopher has spoken) and picks `turn` modulo the number of
 * variants, so a test can say exactly what comes out, and a conversation still does
 * not repeat itself every time. No line names a theme: the themes are the owner's.
 */

/** The most themes a reply lists, so a library of fifty themes does not fill the screen. */
export const MAX_THEMES_LISTED = 8;

/** The variant for a turn, round and round, and safe for a turn below zero. */
function pick(variants: string[], turn: number): string {
  return variants[((turn % variants.length) + variants.length) % variants.length];
}

export function greeting(): string {
  return 'I am the Weeping Philosopher. I keep a shelf of quotes, sorted by what they are about. Tell me what you are in the mood for, and I will see what I have.';
}

/** "3 quotes", "one quote", or "the newest 5 of 12" when only some are shown (they are shown newest first). */
function countPhrase(total: number, shown: number): string {
  if (total === 1) return 'one quote';
  if (shown < total) return `the newest ${shown} of ${total}`;
  return `${total} quotes`;
}

/** The line above the quotes found for `theme`: `total` carry it and `shown` are shown. */
export function foundReply(theme: string, total: number, shown: number, turn: number): string {
  const count = countPhrase(total, shown);
  return pick(
    [
      `On ${theme} I keep ${count}. May they be a comfort, or at least good company.`,
      `I went to the shelf marked "${theme}" and found ${count}. Read them slowly.`,
      `${theme}, then. I have ${count}, for whatever they are worth.`,
    ],
    turn
  );
}

/** When the request is about none of the themes: says so, and lists the themes there are. */
export function nothingFoundReply(themes: string[], turn: number): string {
  const listed = themes.slice(0, MAX_THEMES_LISTED).join(', ');
  const list = themes.length > MAX_THEMES_LISTED ? `${listed}, and more` : listed;
  return pick(
    [
      `I looked, and my shelves hold nothing on that. I keep quotes on: ${list}.`,
      `Nothing of mine speaks to that, I am afraid. Try one of these: ${list}.`,
    ],
    turn
  );
}

/** No quote has a theme yet (the owner tags them by hand), so there is nothing to look for. */
export function noThemesReply(): string {
  return 'My quotes are not sorted by theme yet, so I cannot find any for you. Please come back soon.';
}

/** The library is still being read. */
export function loadingReply(): string {
  return 'The archive is still opening. One moment, please.';
}

/** The library could not be read. */
export function failedReply(): string {
  return 'The archive will not open just now. Please try again in a little while.';
}

/** The line above an author's quotes: `total` are theirs, and `shown` are shown (newest first). */
export function authorReply(author: string, total: number, shown: number, turn: number): string {
  const count = countPhrase(total, shown);
  return pick(
    [`By ${author} I keep ${count}. A good companion for an evening.`, `I have ${count} from ${author}. Read them slowly.`],
    turn
  );
}

/**
 * The line above quotes found by their words and not by a theme: `total` mention the
 * request and `shown` are shown. Search puts the best match first, so a partial list is
 * "the closest", not "the newest".
 */
export function searchFoundReply(total: number, shown: number, turn: number): string {
  const count = total === 1 ? 'one quote' : shown < total ? `the closest ${shown} of ${total}` : `${total} quotes`;
  const mention = total === 1 ? 'mentions' : 'mention';
  return pick(
    [
      `No shelf of mine is marked with that, but I found ${count} that ${mention} it in their own words.`,
      `That is not one of my themes, though ${count} ${mention} it.`,
    ],
    turn
  );
}
