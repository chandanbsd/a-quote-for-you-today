export const NOTES_APP_ID = 'my-quote-for-you-today';
export const NOTES_SCHEMA_VERSION = 1;

/** The quote as it was when the note was last saved. Keeps lists and exports readable offline. */
export type QuoteSnapshot = {
  text: string;
  author: string | null;
  publishedOn: string | null;
};

export type Note = {
  quoteUuid: string;
  text: string;
  /** UTC ISO-8601 with milliseconds. */
  createdAt: string;
  /** UTC ISO-8601 with milliseconds. */
  updatedAt: string;
  quote: QuoteSnapshot;
};

/** The on-device storage format and the export format. */
export type NotesDocument = {
  app: string;
  schemaVersion: number;
  notes: Note[];
};

/** What a screen knows about the quote a note belongs to. */
export type QuoteRef = {
  uuid: string;
  text: string;
  author: string | null;
  publishedOn: string | null;
};

export type RefusalReason =
  | 'not-json'
  | 'not-an-object'
  | 'wrong-app'
  | 'bad-version'
  | 'newer-version'
  | 'bad-notes'
  | 'invalid-entry';

export type ParseResult =
  | { ok: true; document: NotesDocument; skipped: number }
  | { ok: false; reason: RefusalReason };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function emptyDocument(): NotesDocument {
  return { app: NOTES_APP_ID, schemaVersion: NOTES_SCHEMA_VERSION, notes: [] };
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeTimestamp(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const milliseconds = Date.parse(value);
  return Number.isNaN(milliseconds) ? null : new Date(milliseconds).toISOString();
}

/** Missing or null becomes null; any other non-string is invalid (returned as undefined). */
function optionalString(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : undefined;
}

function parseSnapshot(raw: unknown): QuoteSnapshot | null {
  if (!isRecord(raw)) return null;
  const text = raw.text;
  const author = optionalString(raw.author);
  const publishedOn = optionalString(raw.publishedOn);

  if (typeof text !== 'string' || text.trim() === '') return null;
  if (author === undefined || publishedOn === undefined) return null;
  if (publishedOn !== null && !DATE_PATTERN.test(publishedOn)) return null;

  return { text, author, publishedOn };
}

function parseNote(raw: unknown): Note | null {
  if (!isRecord(raw)) return null;
  const quoteUuid = raw.quoteUuid;
  const text = raw.text;
  const createdAt = normalizeTimestamp(raw.createdAt);
  const updatedAt = normalizeTimestamp(raw.updatedAt);
  const quote = parseSnapshot(raw.quote);

  if (!isUuid(quoteUuid)) return null;
  if (typeof text !== 'string' || text.trim() === '') return null;
  if (createdAt === null || updatedAt === null || quote === null) return null;

  return { quoteUuid, text, createdAt, updatedAt, quote };
}

/**
 * Validates untrusted data (an imported file, or the app's own file on load).
 * Whole-file problems refuse the document. Bad entries are skipped and
 * counted, unless `strict` is set, in which case any bad entry refuses the
 * document so that stored text is never silently dropped.
 */
export function parseDocument(raw: unknown, options: { strict?: boolean } = {}): ParseResult {
  if (!isRecord(raw)) return { ok: false, reason: 'not-an-object' };
  if (raw.app !== NOTES_APP_ID) return { ok: false, reason: 'wrong-app' };

  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'bad-version' };
  }
  if (version > NOTES_SCHEMA_VERSION) return { ok: false, reason: 'newer-version' };
  if (!Array.isArray(raw.notes)) return { ok: false, reason: 'bad-notes' };

  const byUuid = new Map<string, Note>();
  let skipped = 0;

  for (const entry of raw.notes) {
    const note = parseNote(entry);
    if (note === null) {
      if (options.strict) return { ok: false, reason: 'invalid-entry' };
      skipped += 1;
      continue;
    }

    const existing = byUuid.get(note.quoteUuid);
    if (existing === undefined) {
      byUuid.set(note.quoteUuid, note);
      continue;
    }

    if (options.strict) return { ok: false, reason: 'invalid-entry' };
    skipped += 1;
    if (Date.parse(note.updatedAt) > Date.parse(existing.updatedAt)) {
      byUuid.set(note.quoteUuid, note);
    }
  }

  return {
    ok: true,
    skipped,
    document: { app: NOTES_APP_ID, schemaVersion: NOTES_SCHEMA_VERSION, notes: [...byUuid.values()] },
  };
}

export function parseDocumentText(text: string, options: { strict?: boolean } = {}): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  return parseDocument(raw, options);
}

/** Written between a newer incoming note and the older local text it replaces. */
export const CONFLICT_DIVIDER = '— earlier version from this device —';

export type MergeCounts = {
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
};

export type MergeResult = { document: NotesDocument; counts: MergeCounts };

export type ExportedDocument = NotesDocument & { exportedAt: string };

/**
 * Merges an incoming (already validated) document into the local one, per
 * quote uuid. Newer wins, but the overwritten local words are kept beneath a
 * divider. Never removes a note. `counts.skipped` is always 0 here: skipped
 * entries are counted by validation.
 */
export function mergeDocuments(local: NotesDocument, incoming: NotesDocument): MergeResult {
  const merged = new Map<string, Note>(local.notes.map((note) => [note.quoteUuid, note]));
  const counts: MergeCounts = { added: 0, updated: 0, unchanged: 0, skipped: 0 };

  for (const next of incoming.notes) {
    const current = merged.get(next.quoteUuid);

    if (current === undefined) {
      merged.set(next.quoteUuid, next);
      counts.added += 1;
      continue;
    }

    if (current.text.trimEnd() === next.text.trimEnd()) {
      counts.unchanged += 1;
      continue;
    }

    if (Date.parse(next.updatedAt) > Date.parse(current.updatedAt)) {
      merged.set(next.quoteUuid, {
        quoteUuid: next.quoteUuid,
        text: `${next.text}\n\n${CONFLICT_DIVIDER}\n\n${current.text}`,
        createdAt:
          Date.parse(next.createdAt) < Date.parse(current.createdAt) ? next.createdAt : current.createdAt,
        updatedAt: next.updatedAt,
        quote: next.quote,
      });
      counts.updated += 1;
      continue;
    }

    counts.unchanged += 1;
  }

  return { document: { ...local, notes: [...merged.values()] }, counts };
}

/**
 * The snapshot to store for a quote, shaped so that loading the app's own
 * file strictly accepts it; null when the quote has no text to record.
 */
function snapshotOf(quote: QuoteRef): QuoteSnapshot | null {
  if (quote.text.trim() === '') return null;
  const { publishedOn } = quote;
  return {
    text: quote.text,
    author: quote.author,
    publishedOn: publishedOn !== null && DATE_PATTERN.test(publishedOn) ? publishedOn : null,
  };
}

/**
 * Creates or edits the note for a quote. Whitespace-only text removes the
 * note. Returns the same object when nothing changes. The quote snapshot is
 * refreshed whenever the text changes. A quote that could not be read back
 * (a uuid that is not lowercase 8-4-4-4-12, or blank text) is not recorded:
 * the strict load of the app's own file refuses the whole file over one bad
 * entry, which would hide every note.
 */
export function upsertNote(
  doc: NotesDocument,
  quote: QuoteRef,
  text: string,
  now: Date
): NotesDocument {
  if (text.trim() === '') return removeNote(doc, quote.uuid);

  const snapshot = snapshotOf(quote);
  if (snapshot === null || !isUuid(quote.uuid)) return doc;

  const stamp = now.toISOString();
  const existing = doc.notes.find((note) => note.quoteUuid === quote.uuid);

  if (existing === undefined) {
    const created: Note = {
      quoteUuid: quote.uuid,
      text,
      createdAt: stamp,
      updatedAt: stamp,
      quote: snapshot,
    };
    return { ...doc, notes: [...doc.notes, created] };
  }

  if (existing.text === text) return doc;

  const updated: Note = { ...existing, text, updatedAt: stamp, quote: snapshot };
  return {
    ...doc,
    notes: doc.notes.map((note) => (note.quoteUuid === quote.uuid ? updated : note)),
  };
}

export function removeNote(doc: NotesDocument, quoteUuid: string): NotesDocument {
  if (!doc.notes.some((note) => note.quoteUuid === quoteUuid)) return doc;
  return { ...doc, notes: doc.notes.filter((note) => note.quoteUuid !== quoteUuid) };
}

/** Most recently edited first; ties broken by uuid so the order is deterministic. */
export function sortedNotes(doc: NotesDocument): Note[] {
  return [...doc.notes].sort((a, b) => {
    const difference = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    return difference !== 0 ? difference : a.quoteUuid.localeCompare(b.quoteUuid);
  });
}
