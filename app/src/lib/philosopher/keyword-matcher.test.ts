import { matchTheme } from './keyword-matcher';

// The themes of the sample data (api/cmd/seed), which is what a library looks like.
const SAMPLE = [
  'courage',
  'death',
  'grief',
  'happiness',
  'hope',
  'love',
  'peace',
  'perseverance',
  'philosophy',
  'solitude',
  'wisdom',
];

describe('matchTheme: a word that names a theme', () => {
  it('finds the theme a request spells out', () => {
    expect(matchTheme('Show me quotes about love', SAMPLE)).toBe('love');
  });

  it('finds the theme from a word that shares its stem: "happy" for happiness', () => {
    expect(matchTheme('Show me happy quotes', SAMPLE)).toBe('happiness');
  });

  it('finds philosophy from "philosophical"', () => {
    expect(matchTheme('philosophical', SAMPLE)).toBe('philosophy');
  });

  it.each([
    ['hopeful quotes', 'hope'],
    ['something peaceful', 'peace'],
    ['persevere through hardship', 'perseverance'],
    ['courageous people', 'courage'],
  ])('finds the theme for "%s"', (request, theme) => {
    expect(matchTheme(request, SAMPLE)).toBe(theme);
  });

  it('takes the first thing the request asks for when it names several', () => {
    expect(matchTheme('happy or love quotes', SAMPLE)).toBe('happiness');
    expect(matchTheme('love or happy quotes', SAMPLE)).toBe('love');
  });

  it('does not match a word that only begins like a theme: "course" is not courage', () => {
    expect(matchTheme('of course', SAMPLE)).toBeNull();
  });

  it('does not match on a short beginning: "wis" is not enough for wisdom', () => {
    expect(matchTheme('wish me luck', SAMPLE)).toBeNull();
  });

  it('does not match a short word that is only part of a theme', () => {
    expect(matchTheme('me', ['meaning'])).toBeNull();
  });
});

describe('matchTheme: what the request looks like does not matter', () => {
  it.each([
    ['upper case', 'SHOW ME HAPPY QUOTES'],
    ['punctuation', 'Show me... happy, quotes?!'],
    ['accents', 'Show me háppy quötes'],
    ['extra spaces', '   show   me   happy   quotes   '],
  ])('%s', (_name, request) => {
    expect(matchTheme(request, SAMPLE)).toBe('happiness');
  });

  it('strips accents from the theme as well as from the request', () => {
    expect(matchTheme('cafe', ['café'])).toBe('café');
  });

  it('returns the theme as the list wrote it, so it can be used to look quotes up', () => {
    expect(matchTheme('self improvement', ['self-improvement'])).toBe('self-improvement');
  });
});

describe('matchTheme: a theme of several words', () => {
  it('matches when the request has those words together', () => {
    expect(matchTheme('quotes about self improvement please', ['self-improvement', 'love'])).toBe(
      'self-improvement'
    );
  });

  it.each(['self', 'improvement'])('does not match on one of its words alone: "%s"', (word) => {
    expect(matchTheme(word, ['self-improvement'])).toBeNull();
  });

  it('does not find its words inside longer words', () => {
    expect(matchTheme('myself improvements', ['self-improvement'])).toBeNull();
  });
});

describe('matchTheme: the alias table', () => {
  it.each([
    ['sad', 'grief'],
    ['funny', 'humor'],
    ['brave', 'courage'],
  ])('maps "%s" to %s when the library has it', (word, theme) => {
    expect(matchTheme(`show me ${word} quotes`, [theme, 'love'])).toBe(theme);
  });

  it('maps a word that shares the alias stem: "bravery" for brave', () => {
    expect(matchTheme('bravery', ['courage'])).toBe('courage');
  });

  it.each([
    ['sad', 'grief'],
    ['funny', 'humor'],
    ['brave', 'courage'],
  ])('ignores "%s" when the library has no %s', (word) => {
    expect(matchTheme(`show me ${word} quotes`, ['love', 'hope'])).toBeNull();
  });

  it('takes the first thing the request asks for, whether it is an alias or a theme', () => {
    expect(matchTheme('sad love quotes', ['grief', 'love'])).toBe('grief');
    expect(matchTheme('love sad quotes', ['grief', 'love'])).toBe('love');
  });
});

describe('matchTheme: no answer', () => {
  it('is null when the request is about none of the themes', () => {
    expect(matchTheme("what's the weather", SAMPLE)).toBeNull();
  });

  it('is null for an empty list of themes', () => {
    expect(matchTheme('show me happy quotes', [])).toBeNull();
  });

  it('is null for an empty request, and for one with no letters', () => {
    expect(matchTheme('', SAMPLE)).toBeNull();
    expect(matchTheme('?!... 🙂', SAMPLE)).toBeNull();
  });
});
