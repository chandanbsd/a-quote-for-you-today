import type { HistoryItem } from '@/types/quote';

import type { Classification } from './classifier';
import { composeReply, MAX_QUOTES_SHOWN, type Library } from './compose-reply';
import { failedReply, loadingReply, noThemesReply } from './persona';

function quote(id: number, themes: string[]): HistoryItem {
  return {
    id,
    text: `Quote ${id}`,
    author: null,
    image_url: null,
    published_on: `2026-09-${String(id).padStart(2, '0')}`,
    themes,
  };
}

const READY: Library = {
  status: 'ready',
  items: [quote(9, ['hope']), quote(8, ['courage']), quote(7, ['hope', 'wisdom']), quote(6, [])],
};

function answering(theme: string | null) {
  return jest.fn(async (_request: string, _themes: string[]): Promise<Classification> => ({ theme, by: 'keyword' }));
}

describe('composeReply: a theme is found', () => {
  it('shows the quotes that carry it, newest first, under a line that names the theme', async () => {
    const reply = await composeReply({ request: 'hope please', library: READY, classify: answering('hope'), turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([9, 7]);
    expect(reply.text).toContain('hope');
    expect(reply.text).toContain('2 quotes');
  });

  it('asks the classifier the request and the themes the library has, sorted', async () => {
    const classify = answering('hope');

    await composeReply({ request: 'hope please', library: READY, classify, turn: 1 });

    expect(classify).toHaveBeenCalledWith('hope please', ['courage', 'hope', 'wisdom']);
  });

  it(`shows at most ${MAX_QUOTES_SHOWN} and says so when there are more`, async () => {
    const items = Array.from({ length: 7 }, (_, i) => quote(i + 1, ['hope']));

    const reply = await composeReply({
      request: 'hope',
      library: { status: 'ready', items },
      classify: answering('hope'),
      turn: 1,
    });

    expect(reply.quotes.map((q) => q.id)).toEqual([7, 6, 5, 4, 3]);
    expect(reply.text).toContain('the newest 5 of 7');
  });

  it('varies its wording with the turn', async () => {
    const first = await composeReply({ request: 'hope', library: READY, classify: answering('hope'), turn: 1 });
    const second = await composeReply({ request: 'hope', library: READY, classify: answering('hope'), turn: 2 });

    expect(first.text).not.toBe(second.text);
  });
});

describe('composeReply: no theme', () => {
  it('lists the themes it has when the request is about none of them', async () => {
    const reply = await composeReply({ request: 'weather', library: READY, classify: answering(null), turn: 1 });

    expect(reply.quotes).toEqual([]);
    expect(reply.text).toContain('courage, hope, wisdom');
  });

  it('does the same when the classifier fails, and does not throw', async () => {
    const classify = jest.fn(async () => Promise.reject(new Error('boom')));

    const reply = await composeReply({ request: 'weather', library: READY, classify, turn: 1 });

    expect(reply.quotes).toEqual([]);
    expect(reply.text).toContain('courage, hope, wisdom');
  });

  it('does the same when the classifier names a theme no quote carries', async () => {
    const reply = await composeReply({ request: 'joy', library: READY, classify: answering('joy'), turn: 1 });

    expect(reply.quotes).toEqual([]);
    expect(reply.text).toContain('courage, hope, wisdom');
  });
});

describe('composeReply: the library is not ready', () => {
  it('says it is still opening, and asks nobody', async () => {
    const classify = answering('hope');

    const reply = await composeReply({ request: 'hope', library: { status: 'loading', items: [] }, classify, turn: 1 });

    expect(reply).toEqual({ text: loadingReply(), quotes: [] });
    expect(classify).not.toHaveBeenCalled();
  });

  it('says it will not open, when the library failed to load, and asks nobody', async () => {
    const classify = answering('hope');

    const reply = await composeReply({ request: 'hope', library: { status: 'error', items: [] }, classify, turn: 1 });

    expect(reply).toEqual({ text: failedReply(), quotes: [] });
    expect(classify).not.toHaveBeenCalled();
  });

  it('says the quotes are not sorted yet, when no quote has a theme, and asks nobody', async () => {
    const classify = answering('hope');
    const untagged: Library = { status: 'ready', items: [quote(1, []), { ...quote(2, []), themes: undefined }] };

    const reply = await composeReply({ request: 'hope', library: untagged, classify, turn: 1 });

    expect(reply).toEqual({ text: noThemesReply(), quotes: [] });
    expect(classify).not.toHaveBeenCalled();
  });
});

function written(id: number, text: string, author: string | null, themes: string[] = []): HistoryItem {
  return { ...quote(id, themes), text, author };
}

describe('composeReply: an author is named', () => {
  const library: Library = {
    status: 'ready',
    items: [
      written(9, 'Know thyself.', 'Socrates', ['wisdom']),
      written(8, 'I went to the woods.', 'Henry David Thoreau', ['philosophy']),
      written(7, 'The unexamined life is not worth living.', 'Socrates', ['philosophy']),
    ],
  };

  it("shows that author's quotes, newest first, under a line that names them, and asks no classifier", async () => {
    const classify = answering('wisdom');

    const reply = await composeReply({ request: 'Show me Socrates', library, classify, turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([9, 7]);
    expect(reply.text).toContain('Socrates');
    expect(classify).not.toHaveBeenCalled();
  });

  it('finds an author by the last name alone', async () => {
    const reply = await composeReply({ request: 'anything by Thoreau', library, classify: answering(null), turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([8]);
    expect(reply.text).toContain('Henry David Thoreau');
  });

  it(`shows at most ${MAX_QUOTES_SHOWN} of an author's quotes, and says there are more`, async () => {
    const many: Library = {
      status: 'ready',
      items: Array.from({ length: 7 }, (_, i) => written(i + 1, `Line ${i + 1}`, 'Socrates', ['wisdom'])),
    };

    const reply = await composeReply({ request: 'Socrates', library: many, classify: answering(null), turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([7, 6, 5, 4, 3]);
    expect(reply.text).toContain('the newest 5 of 7');
  });

  it('works for a library nobody has tagged', async () => {
    const untagged: Library = { status: 'ready', items: [written(1, 'Know thyself.', 'Socrates')] };

    const reply = await composeReply({ request: 'Socrates', library: untagged, classify: answering(null), turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([1]);
  });
});

describe('composeReply: no theme, but words of the request are in quotes', () => {
  const library: Library = {
    status: 'ready',
    items: [written(3, 'I went to the woods because I wished to live deliberately.', null, ['philosophy']), written(2, 'Breathe.', null, ['peace'])],
  };

  it('shows the quotes that contain them, under a line that says it is not one of its themes', async () => {
    const classify = answering(null);

    const reply = await composeReply({ request: 'something about the woods', library, classify, turn: 1 });

    expect(classify).toHaveBeenCalledTimes(1);
    expect(reply.quotes.map((q) => q.id)).toEqual([3]);
    expect(reply.text).toContain('one quote');
  });

  it('prefers a theme to a search: a theme the classifier found shows that theme', async () => {
    const reply = await composeReply({ request: 'woods', library, classify: answering('peace'), turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([2]);
  });

  it(`shows the closest ${MAX_QUOTES_SHOWN} and says how many there are`, async () => {
    const many: Library = {
      status: 'ready',
      items: Array.from({ length: 7 }, (_, i) => written(i + 1, `The sea, number ${i + 1}`, null, ['peace'])),
    };

    const reply = await composeReply({ request: 'the sea', library: many, classify: answering(null), turn: 1 });

    expect(reply.quotes).toHaveLength(MAX_QUOTES_SHOWN);
    expect(reply.text).toContain(`the closest ${MAX_QUOTES_SHOWN} of 7`);
  });

  it('searches a library nobody has tagged, where there is no theme to pick', async () => {
    const untagged: Library = { status: 'ready', items: [written(1, 'I went to the woods.', null)] };
    const classify = answering('woods');

    const reply = await composeReply({ request: 'woods', library: untagged, classify, turn: 1 });

    expect(reply.quotes.map((q) => q.id)).toEqual([1]);
    expect(classify).not.toHaveBeenCalled();
  });

  it('still lists the themes when nothing contains the words either', async () => {
    const reply = await composeReply({ request: 'spaceship', library, classify: answering(null), turn: 1 });

    expect(reply.quotes).toEqual([]);
    expect(reply.text).toContain('peace, philosophy');
  });
});
