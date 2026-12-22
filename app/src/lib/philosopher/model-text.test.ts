import { buildSystemPrompt, readModelAnswer } from './model-text';

const THEMES = ['courage', 'happiness', 'hope'];

describe('buildSystemPrompt', () => {
  it('lists every theme, in the order given', () => {
    expect(buildSystemPrompt(THEMES)).toContain('courage, happiness, hope');
  });

  it('lists only the themes it is given, so a theme nobody tagged cannot be offered', () => {
    const prompt = buildSystemPrompt(['solitude']);

    expect(prompt).toContain('solitude');
    expect(prompt).not.toContain('courage');
    expect(prompt).not.toContain('happiness');
  });

  it('asks for one word from the list, and for "none" when the message is about none of them', () => {
    const prompt = buildSystemPrompt(THEMES);

    expect(prompt).toMatch(/exactly one of these words/i);
    expect(prompt).toMatch(/single word none/i);
  });

  it('never asks the model to write a quote or anything else', () => {
    expect(buildSystemPrompt(THEMES)).toMatch(/never write a quote/i);
  });

  it('keeps each theme on the one line, whatever characters a hand-typed theme holds', () => {
    const prompt = buildSystemPrompt(['love', 'two\nlines', '  spaced   out  ']);

    expect(prompt).toContain('love, two lines, spaced out');
  });
});

describe('readModelAnswer: a reply that is a theme from the list', () => {
  it.each([
    ['exactly', 'hope'],
    ['in capitals', 'HOPE'],
    ['with a capital', 'Hope'],
    ['with spaces and a new line round it', '  hope\n'],
    ['with a full stop', 'hope.'],
    ['in quotation marks', '"hope"'],
    ['in curly quotation marks', '“hope”'],
    ['in backticks', '`hope`'],
    ['in bold', '**hope**'],
    ['with an exclamation mark', 'Hope!'],
  ])('is accepted %s', (_how, reply) => {
    expect(readModelAnswer(reply, THEMES)).toBe('hope');
  });

  it('comes back as the list spells it, so quotes can be looked up with it', () => {
    expect(readModelAnswer('courage', ['Courage'])).toBe('Courage');
  });

  it('works for a theme of several words', () => {
    expect(readModelAnswer('Self-improvement.', ['hope', 'self-improvement'])).toBe('self-improvement');
  });

  it('ignores how many spaces the model puts between the words of such a theme', () => {
    expect(readModelAnswer('inner    peace', ['hope', 'inner peace'])).toBe('inner peace');
  });
});

describe('readModelAnswer: none', () => {
  it.each(['none', 'None', 'NONE.', ' "none" '])('is "none" for %j', (reply) => {
    expect(readModelAnswer(reply, THEMES)).toBe('none');
  });
});

describe('readModelAnswer: a reply that cannot be used', () => {
  it.each([
    ['a theme that is not in the list', 'joy'],
    ['a sentence that holds a theme', 'The theme is hope'],
    ['two themes', 'hope, courage'],
    ['a quote, as a model that ignores its instructions might write one', 'To be or not to be.'],
    ['an empty reply', ''],
    ['only spaces', '   \n '],
    ['only punctuation', '...'],
  ])('is null for %s', (_what, reply) => {
    expect(readModelAnswer(reply, THEMES)).toBeNull();
  });

  it('is null for a theme the list does not have, even when it is a word in the list', () => {
    expect(readModelAnswer('hopeful', THEMES)).toBeNull();
  });
});
