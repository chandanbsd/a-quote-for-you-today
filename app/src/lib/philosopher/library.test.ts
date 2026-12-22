import { addQuotes, quotesForTheme, themesInLibrary } from './library';

// A quote as the library holds it: only the fields these functions read.
function quote(id: number, published_on: string, themes?: string[]) {
  return { id, published_on, themes };
}

describe('themesInLibrary', () => {
  it('lists each theme once, sorted', () => {
    const library = [
      quote(3, '2026-09-05', ['wisdom', 'hope']),
      quote(2, '2026-09-04', ['courage', 'wisdom']),
      quote(1, '2026-09-03', ['hope']),
    ];

    expect(themesInLibrary(library)).toEqual(['courage', 'hope', 'wisdom']);
  });

  it('ignores quotes with no themes, whether the list is empty or missing', () => {
    const library = [quote(3, '2026-09-05', []), quote(2, '2026-09-04'), quote(1, '2026-09-03', ['peace'])];

    expect(themesInLibrary(library)).toEqual(['peace']);
  });

  it('is empty for an empty library, and for one nobody has tagged', () => {
    expect(themesInLibrary([])).toEqual([]);
    expect(themesInLibrary([quote(1, '2026-09-03'), quote(2, '2026-09-04', [])])).toEqual([]);
  });

  it('leaves the quotes as they were', () => {
    const library = [quote(2, '2026-09-04', ['wisdom', 'hope'])];

    themesInLibrary(library);

    expect(library[0].themes).toEqual(['wisdom', 'hope']);
  });
});

describe('quotesForTheme', () => {
  const library = [
    quote(1, '2026-09-01', ['hope']),
    quote(4, '2026-09-04', ['hope', 'wisdom']),
    quote(2, '2026-09-02', ['wisdom']),
    quote(3, '2026-09-03', ['hope']),
    quote(5, '2026-09-05'),
  ];

  it('returns the quotes that carry the theme, newest first, wherever they sit in the library', () => {
    expect(quotesForTheme(library, 'hope', 10).map((q) => q.id)).toEqual([4, 3, 1]);
  });

  it('returns at most `limit`, keeping the newest', () => {
    expect(quotesForTheme(library, 'hope', 2).map((q) => q.id)).toEqual([4, 3]);
  });

  it('returns nothing for a limit of zero or less, not "all but the last"', () => {
    expect(quotesForTheme(library, 'hope', 0)).toEqual([]);
    expect(quotesForTheme(library, 'hope', -1)).toEqual([]);
  });

  it('returns nothing for a theme no quote carries', () => {
    expect(quotesForTheme(library, 'solitude', 10)).toEqual([]);
  });

  it('matches the theme exactly, not as part of another word', () => {
    expect(quotesForTheme([quote(1, '2026-09-01', ['hopeful'])], 'hope', 10)).toEqual([]);
  });

  it('puts the higher id first when two quotes share a date', () => {
    const sameDay = [quote(7, '2026-09-04', ['hope']), quote(9, '2026-09-04', ['hope'])];

    expect(quotesForTheme(sameDay, 'hope', 10).map((q) => q.id)).toEqual([9, 7]);
  });

  it('leaves the library in the order it was in', () => {
    // Its own list: the shared one above would already be sorted if a test before this
    // one had sorted it in place, and then this test could not notice.
    const unsorted = [quote(1, '2026-09-01', ['hope']), quote(3, '2026-09-03', ['hope']), quote(2, '2026-09-02', ['hope'])];

    quotesForTheme(unsorted, 'hope', 10);

    expect(unsorted.map((q) => q.id)).toEqual([1, 3, 2]);
  });
});

describe('addQuotes', () => {
  it('puts the new quotes after the held ones', () => {
    const held = [quote(3, '2026-09-05'), quote(2, '2026-09-04')];
    const more = [quote(1, '2026-09-03')];

    expect(addQuotes(held, more).map((q) => q.id)).toEqual([3, 2, 1]);
  });

  it('adds a quote that is on both lists once, as a page does when a quote moved while it was read', () => {
    const held = [quote(3, '2026-09-05'), quote(2, '2026-09-04')];
    const more = [quote(2, '2026-09-04'), quote(1, '2026-09-03')];

    expect(addQuotes(held, more).map((q) => q.id)).toEqual([3, 2, 1]);
  });

  it('keeps the copy it already held', () => {
    const held = [quote(2, '2026-09-04', ['hope'])];
    const more = [quote(2, '2026-09-04', ['grief'])];

    expect(addQuotes(held, more)[0].themes).toEqual(['hope']);
  });

  it('adds a quote once when the page repeats it', () => {
    expect(addQuotes([], [quote(1, '2026-09-03'), quote(1, '2026-09-03')]).map((q) => q.id)).toEqual([1]);
  });

  it('returns a new list and leaves the held one alone', () => {
    const held = [quote(3, '2026-09-05')];

    const result = addQuotes(held, [quote(2, '2026-09-04')]);

    expect(result).not.toBe(held);
    expect(held).toHaveLength(1);
  });
});
