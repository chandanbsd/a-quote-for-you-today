import {
  CONFLICT_DIVIDER,
  NOTES_APP_ID,
  emptyDocument,
  mergeDocuments,
  parseDocument,
  parseDocumentText,
  removeNote,
  sortedNotes,
  upsertNote,
  type Note,
  type NotesDocument,
} from './notes-core';

const UUID_A = '3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10';
const UUID_B = '9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33';

function rawNote(overrides: Record<string, unknown> = {}) {
  return {
    quoteUuid: UUID_A,
    text: 'Worth asking what I would stop doing.',
    createdAt: '2026-10-11T09:12:00Z',
    updatedAt: '2026-10-11T10:00:00Z',
    quote: {
      text: 'The unexamined life is not worth living.',
      author: 'Socrates',
      publishedOn: '2026-09-05',
    },
    ...overrides,
  };
}

function rawDocument(overrides: Record<string, unknown> = {}) {
  return { app: NOTES_APP_ID, schemaVersion: 1, notes: [rawNote()], ...overrides };
}

describe('emptyDocument', () => {
  it('has the app id, the current schema version and no notes', () => {
    expect(emptyDocument()).toEqual({
      app: 'my-quote-for-you-today',
      schemaVersion: 1,
      notes: [],
    });
  });
});

describe('parseDocument', () => {
  it('accepts a valid document and normalizes timestamps to ISO with milliseconds', () => {
    expect(parseDocument(rawDocument())).toEqual({
      ok: true,
      skipped: 0,
      document: {
        app: 'my-quote-for-you-today',
        schemaVersion: 1,
        notes: [
          {
            quoteUuid: UUID_A,
            text: 'Worth asking what I would stop doing.',
            createdAt: '2026-10-11T09:12:00.000Z',
            updatedAt: '2026-10-11T10:00:00.000Z',
            quote: {
              text: 'The unexamined life is not worth living.',
              author: 'Socrates',
              publishedOn: '2026-09-05',
            },
          },
        ],
      },
    });
  });

  it.each([
    ['an array', [], 'not-an-object'],
    ['a string', 'notes', 'not-an-object'],
    ['null', null, 'not-an-object'],
    ['another app', rawDocument({ app: 'something-else' }), 'wrong-app'],
    ['a missing app', { schemaVersion: 1, notes: [] }, 'wrong-app'],
    ['a string version', rawDocument({ schemaVersion: '1' }), 'bad-version'],
    ['version 0', rawDocument({ schemaVersion: 0 }), 'bad-version'],
    ['a fractional version', rawDocument({ schemaVersion: 1.5 }), 'bad-version'],
    ['a newer version', rawDocument({ schemaVersion: 2 }), 'newer-version'],
    ['notes that are not a list', rawDocument({ notes: {} }), 'bad-notes'],
  ])('refuses the whole file for %s', (_label, raw, reason) => {
    expect(parseDocument(raw)).toEqual({ ok: false, reason });
  });

  it.each([
    ['a uuid that is not uuid-shaped', { quoteUuid: 'nope' }],
    ['an uppercase uuid', { quoteUuid: UUID_A.toUpperCase() }],
    ['empty text', { text: '' }],
    ['whitespace-only text', { text: '  \n ' }],
    ['non-string text', { text: 5 }],
    ['an unparseable createdAt', { createdAt: 'yesterday' }],
    ['a missing updatedAt', { updatedAt: undefined }],
    ['no quote snapshot', { quote: null }],
    ['an empty quote text', { quote: { text: '', author: null, publishedOn: null } }],
    ['a numeric author', { quote: { text: 'Q', author: 5, publishedOn: null } }],
    ['a malformed publishedOn', { quote: { text: 'Q', author: null, publishedOn: '2026-9-5' } }],
  ])('skips and counts an entry with %s', (_label, overrides) => {
    const result = parseDocument(
      rawDocument({ notes: [rawNote(overrides), rawNote({ quoteUuid: UUID_B })] })
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.skipped).toBe(1);
    expect(result.document.notes.map((note) => note.quoteUuid)).toEqual([UUID_B]);
  });

  it('treats a missing author and publishedOn as null', () => {
    const result = parseDocument(rawDocument({ notes: [rawNote({ quote: { text: 'Q' } })] }));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.notes[0].quote).toEqual({ text: 'Q', author: null, publishedOn: null });
  });

  it('keeps the entry with the latest updatedAt when a uuid appears twice and counts the other as skipped', () => {
    const older = rawNote({ text: 'older', updatedAt: '2026-10-11T08:00:00Z' });
    const newer = rawNote({ text: 'newer', updatedAt: '2026-10-11T12:00:00Z' });

    const result = parseDocument(rawDocument({ notes: [newer, older] }));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.notes.map((note) => note.text)).toEqual(['newer']);
    expect(result.skipped).toBe(1);
  });

  it('drops unknown fields', () => {
    const result = parseDocument(
      rawDocument({ extra: 1, notes: [rawNote({ mood: 'calm' })] })
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.keys(result.document.notes[0]).sort()).toEqual([
      'createdAt',
      'quote',
      'quoteUuid',
      'text',
      'updatedAt',
    ]);
  });

  describe('in strict mode (loading the app’s own file)', () => {
    it('refuses a file containing an invalid entry instead of dropping it', () => {
      const raw = rawDocument({ notes: [rawNote(), rawNote({ quoteUuid: UUID_B, text: '' })] });
      expect(parseDocument(raw, { strict: true })).toEqual({ ok: false, reason: 'invalid-entry' });
    });

    it('refuses a file containing a duplicate uuid', () => {
      const raw = rawDocument({ notes: [rawNote(), rawNote({ text: 'again' })] });
      expect(parseDocument(raw, { strict: true })).toEqual({ ok: false, reason: 'invalid-entry' });
    });

    it('accepts a fully valid file', () => {
      expect(parseDocument(rawDocument(), { strict: true }).ok).toBe(true);
    });
  });
});

describe('parseDocumentText', () => {
  it('reports text that is not JSON', () => {
    expect(parseDocumentText('{not json')).toEqual({ ok: false, reason: 'not-json' });
  });

  it('parses valid JSON text', () => {
    const result = parseDocumentText(JSON.stringify(rawDocument()));
    expect(result.ok).toBe(true);
  });

  it('preserves emoji, combining marks, CRLF line endings and a 200,000-character note', () => {
    const text = `😀 café \r\nsecond line\r\n${'x'.repeat(200_000)}`;
    const document = { ...rawDocument(), notes: [rawNote({ text })] };

    const result = parseDocumentText(JSON.stringify(document), { strict: true });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.document.notes[0].text).toBe(text);
  });
});

function note(overrides: Partial<Note> = {}): Note {
  return {
    quoteUuid: UUID_A,
    text: 'local text',
    createdAt: '2026-10-11T09:00:00.000Z',
    updatedAt: '2026-10-11T09:00:00.000Z',
    quote: {
      text: 'The unexamined life is not worth living.',
      author: 'Socrates',
      publishedOn: '2026-09-05',
    },
    ...overrides,
  };
}

function documentOf(...notes: Note[]): NotesDocument {
  return { ...emptyDocument(), notes };
}

describe('mergeDocuments', () => {
  it('adds notes that are not on this device', () => {
    const { document, counts } = mergeDocuments(documentOf(), documentOf(note()));

    expect(counts).toEqual({ added: 1, updated: 0, unchanged: 0, skipped: 0 });
    expect(document.notes).toEqual([note()]);
  });

  it('leaves a note unchanged when the text only differs by trailing whitespace', () => {
    const local = documentOf(note({ text: 'same thought' }));
    const incoming = documentOf(note({ text: 'same thought  \n', updatedAt: '2026-10-12T09:00:00.000Z' }));

    const { document, counts } = mergeDocuments(local, incoming);

    expect(counts).toEqual({ added: 0, updated: 0, unchanged: 1, skipped: 0 });
    expect(document).toEqual(local);
  });

  it('lets a newer incoming note win and keeps the older local text beneath a divider', () => {
    const local = documentOf(
      note({
        text: 'local thought',
        createdAt: '2026-10-10T08:00:00.000Z',
        updatedAt: '2026-10-11T09:00:00.000Z',
      })
    );
    const incoming = documentOf(
      note({
        text: 'phone thought',
        createdAt: '2026-10-11T07:00:00.000Z',
        updatedAt: '2026-10-12T09:00:00.000Z',
        quote: { text: 'Edited quote text', author: null, publishedOn: null },
      })
    );

    const { document, counts } = mergeDocuments(local, incoming);

    expect(counts).toEqual({ added: 0, updated: 1, unchanged: 0, skipped: 0 });
    expect(document.notes).toEqual([
      {
        quoteUuid: UUID_A,
        text: `phone thought\n\n${CONFLICT_DIVIDER}\n\nlocal thought`,
        createdAt: '2026-10-10T08:00:00.000Z',
        updatedAt: '2026-10-12T09:00:00.000Z',
        quote: { text: 'Edited quote text', author: null, publishedOn: null },
      },
    ]);
  });

  it('keeps the local note when the incoming one is older', () => {
    const local = documentOf(note({ text: 'local thought', updatedAt: '2026-10-12T09:00:00.000Z' }));
    const incoming = documentOf(note({ text: 'older thought', updatedAt: '2026-10-11T09:00:00.000Z' }));

    const { document, counts } = mergeDocuments(local, incoming);

    expect(counts).toEqual({ added: 0, updated: 0, unchanged: 1, skipped: 0 });
    expect(document).toEqual(local);
  });

  it('keeps the local note when both have the same timestamp but different text', () => {
    const local = documentOf(note({ text: 'local thought' }));
    const incoming = documentOf(note({ text: 'other thought' }));

    const { document } = mergeDocuments(local, incoming);

    expect(document.notes[0].text).toBe('local thought');
  });

  it('never removes notes that exist only on this device', () => {
    const local = documentOf(note({ quoteUuid: UUID_B, text: 'only here' }));

    const { document } = mergeDocuments(local, documentOf(note()));

    expect(document.notes.map((entry) => entry.quoteUuid).sort()).toEqual([UUID_A, UUID_B].sort());
  });

  it('is idempotent: importing the same file twice changes nothing the second time', () => {
    const local = documentOf(note({ text: 'local thought', updatedAt: '2026-10-11T09:00:00.000Z' }));
    const incoming = documentOf(note({ text: 'phone thought', updatedAt: '2026-10-12T09:00:00.000Z' }));

    const first = mergeDocuments(local, incoming);
    const second = mergeDocuments(first.document, incoming);

    expect(second.document).toEqual(first.document);
    expect(second.counts).toEqual({ added: 0, updated: 0, unchanged: 1, skipped: 0 });
  });
});

describe('upsertNote', () => {
  const QUOTE = {
    uuid: UUID_A,
    text: 'The unexamined life is not worth living.',
    author: 'Socrates',
    publishedOn: '2026-09-05',
  };
  const FIRST = new Date('2026-10-11T09:00:00.000Z');
  const SECOND = new Date('2026-10-11T10:30:00.000Z');

  it('creates a note with createdAt equal to updatedAt and a snapshot of the quote', () => {
    const result = upsertNote(emptyDocument(), QUOTE, 'A thought', FIRST);

    expect(result.notes).toEqual([
      {
        quoteUuid: UUID_A,
        text: 'A thought',
        createdAt: FIRST.toISOString(),
        updatedAt: FIRST.toISOString(),
        quote: { text: QUOTE.text, author: 'Socrates', publishedOn: '2026-09-05' },
      },
    ]);
  });

  it('returns the same document object when the text is unchanged', () => {
    const first = upsertNote(emptyDocument(), QUOTE, 'A thought', FIRST);
    expect(upsertNote(first, QUOTE, 'A thought', SECOND)).toBe(first);
  });

  it('updates the text and updatedAt, keeps createdAt, and refreshes the quote snapshot', () => {
    const first = upsertNote(emptyDocument(), QUOTE, 'first', FIRST);
    const corrected = { ...QUOTE, text: 'Corrected quote text.' };

    const second = upsertNote(first, corrected, 'second', SECOND);

    expect(second.notes).toEqual([
      {
        quoteUuid: UUID_A,
        text: 'second',
        createdAt: FIRST.toISOString(),
        updatedAt: SECOND.toISOString(),
        quote: { text: 'Corrected quote text.', author: 'Socrates', publishedOn: '2026-09-05' },
      },
    ]);
  });

  it('treats whitespace-only text as removing the note', () => {
    const first = upsertNote(emptyDocument(), QUOTE, 'A thought', FIRST);
    expect(upsertNote(first, QUOTE, '  \n ', SECOND).notes).toEqual([]);
  });

  it('does nothing when whitespace-only text is saved for a quote without a note', () => {
    const empty = emptyDocument();
    expect(upsertNote(empty, QUOTE, '   ', FIRST)).toBe(empty);
  });

  it('does not mutate its input', () => {
    const first = upsertNote(emptyDocument(), QUOTE, 'first', FIRST);
    const snapshot = JSON.stringify(first);

    upsertNote(first, QUOTE, 'second', SECOND);

    expect(JSON.stringify(first)).toBe(snapshot);
  });

  // The app loads its own file strictly: one entry it would refuse makes the
  // whole file unreadable. So nothing is recorded that could not be read back.
  describe('only records what the strict loader accepts', () => {
    it.each([
      ['an uppercase uuid', '3F2B8C1E-5D44-4A1B-9A6E-0C7D2E9F1A10'],
      ['a uuid-shaped string with the wrong grouping', '3f2b8c1e5d444a1b9a6e0c7d2e9f1a10'],
      ['text that is not a uuid', 'not-a-uuid'],
      ['an empty uuid', ''],
    ])('ignores a quote with %s', (_label, uuid) => {
      const empty = emptyDocument();

      expect(upsertNote(empty, { ...QUOTE, uuid }, 'A thought', FIRST)).toBe(empty);
    });

    it('ignores a quote whose text is blank', () => {
      const empty = emptyDocument();

      expect(upsertNote(empty, { ...QUOTE, text: '  \n' }, 'A thought', FIRST)).toBe(empty);
    });

    it.each([['2026-09-05T00:00:00Z'], ['yesterday'], ['']])(
      'stores a publishedOn of %p as null so the file stays loadable',
      (publishedOn) => {
        const result = upsertNote(emptyDocument(), { ...QUOTE, publishedOn }, 'A thought', FIRST);

        expect(result.notes[0].quote.publishedOn).toBeNull();
        expect(parseDocument(JSON.parse(JSON.stringify(result)), { strict: true }).ok).toBe(true);
      }
    );

    it('keeps a publishedOn that is a plain date', () => {
      const result = upsertNote(emptyDocument(), QUOTE, 'A thought', FIRST);

      expect(result.notes[0].quote.publishedOn).toBe('2026-09-05');
    });
  });
});

describe('removeNote', () => {
  it('removes the note for a quote', () => {
    const result = removeNote(documentOf(note(), note({ quoteUuid: UUID_B })), UUID_A);
    expect(result.notes.map((entry) => entry.quoteUuid)).toEqual([UUID_B]);
  });

  it('returns the same document object when there is no such note', () => {
    const doc = documentOf(note());
    expect(removeNote(doc, UUID_B)).toBe(doc);
  });
});

describe('sortedNotes', () => {
  it('orders by updatedAt descending and breaks ties by uuid', () => {
    const doc = documentOf(
      note({ quoteUuid: UUID_B, updatedAt: '2026-10-11T09:00:00.000Z' }),
      note({ quoteUuid: UUID_A, updatedAt: '2026-10-11T09:00:00.000Z' }),
      note({ quoteUuid: '11111111-1111-4111-8111-111111111111', updatedAt: '2026-10-12T09:00:00.000Z' })
    );

    expect(sortedNotes(doc).map((entry) => entry.quoteUuid)).toEqual([
      '11111111-1111-4111-8111-111111111111',
      UUID_A,
      UUID_B,
    ]);
  });
});
