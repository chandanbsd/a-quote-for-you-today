import {
  authorReply,
  failedReply,
  foundReply,
  greeting,
  loadingReply,
  MAX_THEMES_LISTED,
  noThemesReply,
  nothingFoundReply,
  searchFoundReply,
} from './persona';

const VARIANTS = 3;

describe('greeting', () => {
  it('says who is speaking and what to ask for', () => {
    expect(greeting()).toContain('Weeping Philosopher');
    expect(greeting()).toMatch(/quotes/i);
  });
});

describe('foundReply', () => {
  it('names the theme and says how many quotes there are', () => {
    for (let turn = 0; turn < VARIANTS; turn++) {
      const text = foundReply('hope', 3, 3, turn);

      expect(text).toContain('hope');
      expect(text).toContain('3 quotes');
    }
  });

  it('says "one quote" for one', () => {
    for (let turn = 0; turn < VARIANTS; turn++) {
      expect(foundReply('hope', 1, 1, turn)).toContain('one quote');
      expect(foundReply('hope', 1, 1, turn)).not.toContain('1 quotes');
    }
  });

  it('says it is the newest ones when it shows fewer than it has', () => {
    for (let turn = 0; turn < VARIANTS; turn++) {
      expect(foundReply('hope', 12, 5, turn)).toContain('the newest 5 of 12');
    }
  });

  it('does not say the same thing every time, and comes round again after the last variant', () => {
    const texts = Array.from({ length: VARIANTS }, (_, turn) => foundReply('hope', 3, 3, turn));

    expect(new Set(texts).size).toBe(VARIANTS);
    expect(foundReply('hope', 3, 3, VARIANTS)).toBe(texts[0]);
    expect(foundReply('hope', 3, 3, VARIANTS + 1)).toBe(texts[1]);
  });

  it('copes with a turn below zero', () => {
    expect(foundReply('hope', 3, 3, -1)).toContain('hope');
  });
});

describe('nothingFoundReply', () => {
  it('lists the themes the library has, in the order given', () => {
    for (let turn = 0; turn < VARIANTS; turn++) {
      expect(nothingFoundReply(['courage', 'hope', 'wisdom'], turn)).toContain('courage, hope, wisdom');
    }
  });

  it(`lists no more than ${MAX_THEMES_LISTED}, and says there are more`, () => {
    const themes = Array.from({ length: MAX_THEMES_LISTED + 4 }, (_, i) => `theme${String.fromCharCode(97 + i)}`);

    const text = nothingFoundReply(themes, 0);

    expect(text).toContain(themes[MAX_THEMES_LISTED - 1]);
    expect(text).not.toContain(themes[MAX_THEMES_LISTED]);
    expect(text).toMatch(/and more/);
  });

  it('does not say "and more" when it lists them all', () => {
    expect(nothingFoundReply(['courage', 'hope'], 0)).not.toMatch(/and more/);
  });

  it('does not say "and more" for exactly as many themes as it lists', () => {
    const themes = Array.from({ length: MAX_THEMES_LISTED }, (_, i) => `theme${String.fromCharCode(97 + i)}`);

    expect(nothingFoundReply(themes, 0)).not.toMatch(/and more/);
  });

  it('does not say the same thing every time', () => {
    const texts = Array.from({ length: 2 }, (_, turn) => nothingFoundReply(['hope'], turn));

    expect(new Set(texts).size).toBe(2);
  });
});

describe('the other replies', () => {
  it('each say something, and something different', () => {
    const lines = [noThemesReply(), loadingReply(), failedReply()];

    expect(lines.every((line) => line.length > 10)).toBe(true);
    expect(new Set(lines).size).toBe(3);
  });

  it('tell a person whose quotes are not sorted yet that they are not, rather than that nothing matched', () => {
    expect(noThemesReply()).toMatch(/not sorted/i);
  });
});

describe('authorReply', () => {
  it('names the author and says how many quotes there are', () => {
    for (let turn = 0; turn < 2; turn++) {
      const text = authorReply('Socrates', 3, 3, turn);

      expect(text).toContain('Socrates');
      expect(text).toContain('3 quotes');
    }
  });

  it('says "one quote" for one, and "the newest 5 of 12" when it shows fewer than it has', () => {
    for (let turn = 0; turn < 2; turn++) {
      expect(authorReply('Socrates', 1, 1, turn)).toContain('one quote');
      expect(authorReply('Socrates', 12, 5, turn)).toContain('the newest 5 of 12');
    }
  });

  it('does not say the same thing every time, and comes round again', () => {
    expect(authorReply('Socrates', 3, 3, 0)).not.toBe(authorReply('Socrates', 3, 3, 1));
    expect(authorReply('Socrates', 3, 3, 2)).toBe(authorReply('Socrates', 3, 3, 0));
  });
});

describe('searchFoundReply', () => {
  it('says it is not one of its themes, and how many quotes mention it', () => {
    for (let turn = 0; turn < 2; turn++) {
      expect(searchFoundReply(3, 3, turn)).toContain('3 quotes');
      expect(searchFoundReply(3, 3, turn)).toMatch(/theme|shelf/i);
    }
  });

  it('says "one quote" for one, and agrees with it', () => {
    for (let turn = 0; turn < 2; turn++) {
      const text = searchFoundReply(1, 1, turn);

      expect(text).toContain('one quote');
      expect(text).not.toMatch(/ mention /);
    }
  });

  it('says it is the closest ones, not the newest, when it shows fewer than it has: search puts the best first', () => {
    for (let turn = 0; turn < 2; turn++) {
      expect(searchFoundReply(12, 5, turn)).toContain('the closest 5 of 12');
    }
  });

  it('does not say the same thing every time', () => {
    expect(searchFoundReply(3, 3, 0)).not.toBe(searchFoundReply(3, 3, 1));
  });
});
