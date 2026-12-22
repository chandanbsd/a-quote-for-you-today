import { quotesByAuthor, searchQuotes } from './text-search';

function quote(id: number, text: string, author: string | null, themes: string[] = []) {
  return { id, text, author, published_on: `2026-09-${String(id).padStart(2, '0')}`, themes };
}

const SOCRATES = quote(1, 'The unexamined life is not worth living.', 'Socrates', ['philosophy', 'wisdom']);
const THOREAU = quote(2, 'I went to the woods because I wished to live deliberately.', 'Henry David Thoreau', ['philosophy']);
const BREATHE = quote(3, 'Breathe.', null, ['peace']);
const DICKINSON = quote(4, 'Hope is the thing with feathers that perches in the soul.', 'Emily Dickinson', ['hope']);
const ARNOLD = quote(5, 'The sea is calm to-night, the tide is full, the moon lies fair.', 'Matthew Arnold');
const KINDNESS = quote(6, 'Be kind, for everyone you meet is fighting a hard battle.', null);
const LIBRARY = [SOCRATES, THOREAU, BREATHE, DICKINSON, ARNOLD, KINDNESS];

const ids = (quotes: { id: number }[]) => quotes.map((q) => q.id);

describe('searchQuotes: what it finds', () => {
  it('a quote by a word in its text', () => {
    expect(ids(searchQuotes(LIBRARY, 'woods', 10))).toEqual([2]);
  });

  it('a quote by a form of a word in it: "feather" for "feathers"', () => {
    expect(ids(searchQuotes(LIBRARY, 'feather', 10))).toEqual([4]);
  });

  it('a quote by its author, by the name or part of it', () => {
    expect(ids(searchQuotes(LIBRARY, 'Dickinson', 10))).toEqual([4]);
    expect(ids(searchQuotes(LIBRARY, 'Emily', 10))).toEqual([4]);
  });

  it('a quote by one of its theme tags', () => {
    expect(ids(searchQuotes(LIBRARY, 'peace', 10))).toEqual([3]);
  });

  it('whatever the case or the accents', () => {
    expect(ids(searchQuotes(LIBRARY, 'WOODS', 10))).toEqual([2]);
    expect(ids(searchQuotes(LIBRARY, 'wööds', 10))).toEqual([2]);
  });

  it('works through the words that only make it a request: "Show me quotes about the woods please"', () => {
    expect(ids(searchQuotes(LIBRARY, 'Show me quotes about the woods please', 10))).toEqual([2]);
  });
});

describe('searchQuotes: what it returns first', () => {
  it('the quote that has more of the request in it', () => {
    const both = quote(7, 'Calm seas and a calm mind.', null);

    expect(ids(searchQuotes([...LIBRARY, both], 'calm sea', 10))[0]).toBe(5);
  });

  it('a word that few quotes have counts for more than one that many have', () => {
    // Four quotes of the same length. Each of the first matches one word of the request,
    // "life", which most quotes have; the oldest matches "sighs", which only it has. Were the
    // two words worth the same, the newest quote would come first.
    const library = [
      quote(5, 'life goes on forever', null),
      quote(4, 'life is rather short', null),
      quote(3, 'life can be long', null),
      quote(2, 'life asks for courage', null),
      quote(1, 'a bridge of sighs', null),
    ];

    expect(ids(searchQuotes(library, 'life sighs', 10))[0]).toBe(1);
  });

  it('the newest first when quotes match equally well', () => {
    const library = [quote(1, 'the sea', null), quote(3, 'the sea', null), quote(2, 'the sea', null)];

    expect(ids(searchQuotes(library, 'sea', 10))).toEqual([3, 2, 1]);
  });

  it('no more than the limit, and nothing for a limit of zero or less', () => {
    const library = [quote(1, 'the sea', null), quote(2, 'the sea', null), quote(3, 'the sea', null)];

    expect(searchQuotes(library, 'sea', 2)).toHaveLength(2);
    expect(searchQuotes(library, 'sea', 0)).toEqual([]);
    expect(searchQuotes(library, 'sea', -1)).toEqual([]);
  });
});

describe('searchQuotes: what it will not find', () => {
  it('nothing for a request that has none of the words of any quote', () => {
    expect(searchQuotes(LIBRARY, 'spaceship', 10)).toEqual([]);
  });

  it('nothing for a request that is only generic words, or only punctuation', () => {
    expect(searchQuotes(LIBRARY, 'show me some quotes', 10)).toEqual([]);
    expect(searchQuotes(LIBRARY, '?!...', 10)).toEqual([]);
    expect(searchQuotes(LIBRARY, '', 10)).toEqual([]);
  });

  it('nothing for a quote that has only a small part of a long request', () => {
    expect(searchQuotes(LIBRARY, 'woods spaceship rocket', 10)).toEqual([]);
  });

  it('a quote that has half of the request', () => {
    expect(ids(searchQuotes(LIBRARY, 'woods spaceship', 10))).toEqual([2]);
  });

  it('no word of a few letters is matched as the start of another', () => {
    expect(searchQuotes(LIBRARY, 'sho', 10)).toEqual([]);
  });

  it('nothing for an empty library', () => {
    expect(searchQuotes([], 'woods', 10)).toEqual([]);
  });

  it('leaves the library in the order it was in', () => {
    const library = [quote(1, 'the sea', null), quote(3, 'the sea', null), quote(2, 'the sea', null)];

    searchQuotes(library, 'sea', 10);

    expect(ids(library)).toEqual([1, 3, 2]);
  });
});

describe('quotesByAuthor', () => {
  it('finds the author a request names, with all their quotes, newest first', () => {
    const second = quote(8, 'Know thyself.', 'Socrates');

    const result = quotesByAuthor([...LIBRARY, second], 'Show me Socrates quotes');

    expect(result?.author).toBe('Socrates');
    expect(ids(result!.quotes)).toEqual([8, 1]);
  });

  it('finds an author by the last name alone, as the library spells the full name', () => {
    expect(quotesByAuthor(LIBRARY, 'something by Thoreau')?.author).toBe('Henry David Thoreau');
    expect(quotesByAuthor(LIBRARY, "Thoreau's best")?.author).toBe('Henry David Thoreau');
  });

  it('is null when the request names no author', () => {
    expect(quotesByAuthor(LIBRARY, 'Show me happy quotes')).toBeNull();
    expect(quotesByAuthor(LIBRARY, '')).toBeNull();
  });

  it('does not take part of a word for a name', () => {
    expect(quotesByAuthor(LIBRARY, 'thor')).toBeNull();
    expect(quotesByAuthor(LIBRARY, 'Socrateses')).toBeNull();
  });

  it('takes the author named first when the request names two', () => {
    expect(quotesByAuthor(LIBRARY, 'Thoreau and Socrates')?.author).toBe('Henry David Thoreau');
    expect(quotesByAuthor(LIBRARY, 'Socrates and Thoreau')?.author).toBe('Socrates');
  });

  it('is null for a library whose quotes have no authors, or none at all', () => {
    expect(quotesByAuthor([BREATHE, KINDNESS], 'Socrates')).toBeNull();
    expect(quotesByAuthor([], 'Socrates')).toBeNull();
  });
});
