# 12 · The notes core

> The rules of notes, written as plain functions with no React, no disk and no clock: validate, merge, create, remove, sort.

| | |
|---|---|
| **You will learn** | The product rules for notes · the document format · defensive validation of untrusted data · strict vs lenient parsing · the merge algorithm and its guarantees · immutable updates that return the *same object* when nothing changed |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md) and [10](10-app-architecture.md). Notes appear in the product as described in chapter [0](00-big-picture.md) |
| **Reading time** | about 45 minutes |
| **Code touched** | `app/src/lib/notes/notes-core.ts` (286 lines) and its test file |

---

## 1. What problem this layer solves

A user can write **one private note per quote**. The notes live on the device in a single JSON file, and can be exported and imported. Everything the *business rules* need to decide (is this file valid? what happens when two copies disagree? what does saving blank text mean?) is in one file, `notes-core.ts`, as **pure functions**:

| A pure function… | …means here |
|---|---|
| Takes inputs, returns a value | No `await`, no `fetch`, no file access |
| Reads no hidden state | Even the clock is passed in (`now: Date`) |
| Changes nothing it was given | It returns a **new** document and leaves the old one alone |
| Gives the same answer for the same input | Trivially unit-testable, with no mocks |

> **Coming from C#:** this is a domain service made of `static` methods over immutable `record`s, the kind you test with plain arrays and no Moq. The difference is only that TypeScript spells "immutable record" as "an object you promise not to change".

Everything above this layer (storage in chapter [13](13-notes-storage.md), the repository in chapter [14](14-notes-repository-and-react.md), the UI in chapter [17](17-the-quote-screen.md)) is plumbing around these rules.

---

## 2. The rules, in plain language

These were decided during design, before any code was written. The code implements them literally.

| # | Rule | Implemented by |
|---|---|---|
| 1 | One note per quote, identified by the quote's `uuid` | `quoteUuid` is the key everywhere |
| 2 | Whitespace-only text is not a note: saving it **removes** the note | `upsertNote` |
| 3 | A note carries a **snapshot** of its quote, so lists and exports stay readable offline | `QuoteSnapshot` |
| 4 | Files from outside are untrusted: validate everything | `parseDocument` |
| 5 | The app's *own* file is validated **strictly**: one bad entry makes the whole file "unreadable" so no text is ever silently dropped | `{ strict: true }` |
| 6 | Importing: **newer wins**, but the older local text is kept beneath a divider. Import **never removes** a note | `mergeDocuments` |
| 7 | Importing the same file twice changes nothing the second time | idempotent merge |
| 8 | Timestamps are UTC ISO-8601 strings | `normalizeTimestamp` |

---

## 3. The data model

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

Four types, and one important idea: **`NotesDocument` is both the storage format and the export format.** The file on disk *is* the backup you share; there is no second serialisation. A backup made on an iPhone imports on an Android tablet and back.

Here is a real document, produced by running `upsertNote` once:

```json
{
  "app": "my-quote-for-you-today",
  "schemaVersion": 1,
  "notes": [
    {
      "quoteUuid": "3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10",
      "text": "Worth asking what I would stop doing.",
      "createdAt": "2026-10-11T09:12:00.000Z",
      "updatedAt": "2026-10-11T09:12:00.000Z",
      "quote": {
        "text": "The unexamined life is not worth living.",
        "author": "Socrates",
        "publishedOn": "2026-09-05"
      }
    }
  ]
}
```

| Field | Purpose |
|---|---|
| `app` | A magic string so the importer can refuse a JSON file from some other program |
| `schemaVersion` | Lets a future format migrate. A file with a **higher** number than this build supports is refused ("made by a newer version") |
| `quoteUuid` | The key. Lower-case 8-4-4-4-12 hex, from the API |
| `createdAt` / `updatedAt` | `updatedAt` drives sort order and merge ("newer wins") |
| `quote` | The snapshot. `author` and `publishedOn` may be `null`; **no image URL is stored** |

`QuoteRef` is the *input* a screen has (the live quote); `QuoteSnapshot` is what gets *stored*. They differ only by the `uuid`, which is stored as the note's key instead.

---

## 4. Validation: trusting nothing

TypeScript's types vanish at runtime (chapter [1](01-rosetta-stone.md)). A file the user picked could be anything, so the engine checks **every field by hand**, building small helpers up into a whole-document parser.

### 4.1 The small helpers

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

- Every parameter that comes from outside is typed **`unknown`**, TypeScript's safe "could be anything" type. You cannot touch an `unknown` until you have narrowed it, which is exactly the discipline you want.
- `isUuid` and `isRecord` are **type predicates** (`value is string`): when they return `true`, the compiler narrows the type on the caller's side.
- `isRecord` excludes `null` (because `typeof null === 'object'` in JavaScript) and arrays.
- `UUID_PATTERN` is deliberately **lower-case only**. A quote's uuid comes from the API in that form; accepting upper-case would let two spellings of one id become two different notes.

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

- `normalizeTimestamp` accepts any date string JavaScript can parse and **re-emits it in one canonical form** (`…T09:00:00.000Z`). From then on, string comparison and `Date.parse` agree.
- `optionalString` uses **three** return values with distinct meanings: a string (present), `null` (legitimately absent), and `undefined` (present but the *wrong type*, so invalid). It is a small trick that avoids a separate `valid` flag.

### 4.2 One note

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

Both return **either a clean typed value or `null`**. Notice the final `return { quoteUuid, text, … }`: it builds a *new* object from the validated pieces, so any **unknown extra fields in the input are dropped** (a test pins that). The output is guaranteed to have exactly the shape of `Note`.

### 4.3 The whole document

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

`ParseResult` is a **tagged union** again: you cannot read `document` without first checking `ok`. The result carries a *reason code*, not a message, so the UI layer decides the wording (chapter [15](15-notes-backup.md)).

**`app/src/lib/notes/notes-core.ts`**

```ts
export function parseDocument(raw: unknown, options: { strict?: boolean } = {}): ParseResult {
  if (!isRecord(raw)) return { ok: false, reason: 'not-an-object' };
  if (raw.app !== NOTES_APP_ID) return { ok: false, reason: 'wrong-app' };

  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'bad-version' };
  }
  if (version > NOTES_SCHEMA_VERSION) return { ok: false, reason: 'newer-version' };
  if (!Array.isArray(raw.notes)) return { ok: false, reason: 'bad-notes' };
```

```mermaid
flowchart TD
  start(["raw value"]) --> a{"is it an object?"}
  a -- no --> r1["refuse: not-an-object"]
  a -- yes --> b{"app = my-quote-for-you-today?"}
  b -- no --> r2["refuse: wrong-app"]
  b -- yes --> c{"schemaVersion is an integer ≥ 1?"}
  c -- no --> r3["refuse: bad-version"]
  c -- yes --> d{"≤ the version this build supports?"}
  d -- no --> r4["refuse: newer-version"]
  d -- yes --> e{"notes is an array?"}
  e -- no --> r5["refuse: bad-notes"]
  e -- yes --> f["check each entry<br/>(next diagram)"]
```

After the whole-file checks pass, each entry is examined:

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

### 4.4 Strict versus lenient: the most important idea here

```mermaid
flowchart LR
  subgraph imp["Importing a backup (lenient)"]
    i1["one bad entry"] --> i2["skipped, counted"]
    i2 --> i3["good entries still imported:<br/>'3 added · 1 skipped'"]
  end
  subgraph load["Loading the app's own file (strict)"]
    l1["one bad entry"] --> l2["the WHOLE file is 'unreadable'"]
    l2 --> l3["file kept aside, never deleted;<br/>user told to import a backup"]
  end
```

| | **Lenient** (import) | **Strict** (load) |
|---|---|---|
| Source | A file someone picked | The app's own `notes.json` |
| One bad entry | Skipped and **counted** | The **whole file** is refused |
| Duplicate uuid | Keep the newer; count the other as skipped | Refused |
| Why | Salvage what you can from a foreign file | **Never silently drop words the user wrote.** If the app's own file contains something unreadable, hiding it by dropping it would be data loss; refusing makes it visible and recoverable |

I ran both modes on the same two-entry input (one good, one with `quoteUuid: "not-a-uuid"`):

```text
lenient (import) : {"ok":true,"skipped":1,"notes":1}
strict  (load)   : {"ok":false,"reason":"invalid-entry"}
```

**`app/src/lib/notes/notes-core.ts`**

```ts
export function parseDocumentText(text: string, options: { strict?: boolean } = {}): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'not-json' };
  }
  return parseDocument(raw, options);
}
```

`parseDocumentText` adds the one step that can *throw*: `JSON.parse`. Its `try/catch` turns that exception into the same result type, so callers have a single, exception-free API.

---

## 5. Merging

### 5.1 The decision

A merge combines a **local** document with a validated **incoming** one, note by note, keyed on `quoteUuid`. The rule for each incoming note:

```mermaid
flowchart TD
  n["incoming note N<br/>(L = local note with the same uuid)"] --> q1{"L exists?"}
  q1 -- no --> add["ADD N as it is<br/>counts.added"]
  q1 -- yes --> q2{"same text after<br/>trimming trailing whitespace?"}
  q2 -- yes --> same["no change<br/>counts.unchanged"]
  q2 -- no --> q3{"N.updatedAt later than L.updatedAt?"}
  q3 -- yes --> upd["UPDATE: N's text, then a divider,<br/>then L's older text<br/>counts.updated"]
  q3 -- no --> keep["keep L<br/>counts.unchanged"]
```

### 5.2 The code

**`app/src/lib/notes/notes-core.ts`**

```ts
/** Written between a newer incoming note and the older local text it replaces. */
export const CONFLICT_DIVIDER = '— earlier version from this device —';

export type MergeCounts = {
  added: number;
  updated: number;
  unchanged: number;
  skipped: number;
};
```

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

Read the structure: a `Map` seeded with the local notes, then **one loop** that classifies each incoming note and updates the map. Every branch ends with `continue`, so the cases never fall through to each other.

### 5.3 A worked conflict (real output)

You wrote a note on your phone on 2 October. On 5 October you edited the same quote's note on a tablet and exported that. Now you import the tablet's file on the phone:

| | Local (phone) | Incoming (tablet) |
|---|---|---|
| `text` | `My note on the phone.` | `Edited on the tablet.` |
| `createdAt` | 2026-10-01 08:00 | 2026-10-01 09:00 |
| `updatedAt` | 2026-10-02 08:00 | 2026-10-05 09:00 |

Running the real function produces:

```text
merge counts     : {"added":0,"updated":1,"unchanged":0,"skipped":0}
merged text      : "Edited on the tablet.\n\n— earlier version from this device —\n\nMy note on the phone."
createdAt/updated: 2026-10-01T08:00:00.000Z 2026-10-05T09:00:00.000Z
```

- The **newer text comes first**, then the divider, then the older local words: **nothing is lost**.
- `createdAt` is the **earlier** of the two (the note has existed since 08:00), and `updatedAt` is the incoming one.
- The snapshot is taken from the newer note.

Then the two guarantees from the rules table:

```text
import twice     : {"added":0,"updated":0,"unchanged":1,"skipped":0}
older incoming   : {"added":0,"updated":0,"unchanged":1,"skipped":0} | local text kept: "My note on the phone."
```

- **Idempotent.** After the merge the local `updatedAt` equals the incoming one, so the file is no longer "newer"; a second import changes nothing.
- **Older incoming never overwrites** newer local text. (Equal timestamps with different text also keep the local note.)

> [!NOTE]
> There are **no tombstones**: nothing records that a note was deleted. Importing an older backup can therefore *bring back* a note you deleted. The design accepts this and documents it as a limitation (a test even pins it in the repository's tests).

### 5.4 Counting skipped entries

`mergeDocuments` always reports `skipped: 0`. Skipping happens earlier, in validation; the repository adds that number back (`{ ...merged.counts, skipped }`, chapter [14](14-notes-repository-and-react.md)). That keeps each function responsible for one thing.

---

## 6. Creating, editing and removing

### 6.1 `upsertNote`

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

| Step | Behaviour |
|---|---|
| Whitespace-only `text` | **Removes** the note (rule 2) |
| Quote cannot be read back later (bad uuid, blank quote text) | **Returns `doc` unchanged**: refuse to record something the strict loader would reject, because one bad entry would hide *every* note |
| `now` is a parameter | The function never calls `new Date()`; the caller passes the clock |

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

Three outcomes: **create** (append a new note), **no-op** (`return doc`: the *same object*), **update** (replace one element via `map`, keeping `createdAt`).

Running it:

```text
after first save: createdAt = updatedAt = 2026-10-11T09:12:00.000Z
identical text returns the SAME object: true
after edit: createdAt 2026-10-11T09:12:00.000Z, updatedAt 2026-10-11T10:00:00.000Z
whitespace-only text: notes = []
```

> [!IMPORTANT]
> **Why "return the same object" matters.** The repository compares `next === document` to decide whether anything changed (and so whether to notify the UI and save). React's `useSyncExternalStore` also compares snapshots by identity. Returning a fresh-but-equal object would trigger a re-render and a disk write on every keystroke that did not actually change the text. Immutable updates plus identity returns are what make those cheap.

### 6.2 `removeNote`, `sortedNotes`

**`app/src/lib/notes/notes-core.ts`**

```ts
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
```

- `removeNote` returns the same object when there is nothing to remove, like `upsertNote`.
- `sortedNotes` **copies before sorting** (`[...doc.notes].sort`): `Array.prototype.sort` mutates in place, and the document must stay untouched. The `localeCompare` tiebreak makes the order deterministic, which keeps lists from "jumping" between renders.

### The immutable-update cheat sheet

| Want | Write | Not |
|---|---|---|
| Append | `[...items, x]` | `items.push(x)` |
| Replace one | `items.map(i => i.id === id ? updated : i)` | `items[idx] = updated` |
| Remove | `items.filter(i => i.id !== id)` | `items.splice(idx, 1)` |
| Change a field | `{ ...obj, field: v }` | `obj.field = v` |
| Sort | `[...items].sort(cmp)` | `items.sort(cmp)` |

---

## 7. How the tests pin this down

`notes-core.test.ts` runs 57 test cases (several are rows of `it.each` tables). They read like the rules table:

| Group | Examples |
|---|---|
| `parseDocument` | accepts a valid document and normalises timestamps; each refusal reason (table-driven with `it.each`); a missing author becomes null; duplicate uuids keep the latest; unknown fields dropped |
| strict mode | refuses an invalid entry; refuses a duplicate; accepts a fully valid file |
| text handling | preserves emoji, combining marks, CRLF line endings and a **200,000-character note** |
| `mergeDocuments` | adds, trailing-whitespace-only difference is unchanged, newer wins with divider, older is kept, equal timestamps keep local, never removes, **is idempotent** |
| `upsertNote` | creates with `createdAt = updatedAt`; returns the same object if unchanged; refreshes the snapshot; whitespace removes; **does not mutate its input**; records only what the strict loader accepts |
| `sortedNotes` | by `updatedAt` descending, ties by uuid |

Because the functions are pure, each test is "build a document, call the function, look at the result", with no setup beyond a fixed date.

---

## Recap

- The notes core is pure functions over an immutable `NotesDocument` that is both the storage and the export format.
- Everything from outside is `unknown` and validated field by field; results are tagged unions with a reason code.
- **Lenient** parsing for imports (skip and count), **strict** parsing for the app's own file (refuse, so nothing is silently dropped).
- Merge: add new, keep equal, newer wins with the older text preserved beneath a divider, never remove, idempotent.
- Updates are immutable and return the *same object* when nothing changed.

## Check yourself

<details>
<summary>1. A backup file contains 10 notes; one has an invalid <code>quoteUuid</code>. What does an import report, and what would loading the same content as the app's own file do?</summary>

Import (lenient): 9 notes are processed and 1 is counted under `skipped`. Load (strict): the whole file is refused with `invalid-entry`, kept aside, and the user is told to import a backup.
</details>

<details>
<summary>2. Two notes for the same quote have <code>updatedAt</code> equal to the second, with different text. What does a merge keep?</summary>

The **local** note. Only a strictly newer incoming note wins, so the tie counts as `unchanged`.
</details>

<details>
<summary>3. Why does <code>sortedNotes</code> write <code>[...doc.notes].sort(…)</code>?</summary>

`sort` mutates the array it is called on. Copying first keeps the document immutable, which the repository's identity checks rely on.
</details>

<details>
<summary>4. Why is the clock a parameter (<code>now: Date</code>) of <code>upsertNote</code>?</summary>

So the function stays pure and deterministic: tests pass a fixed date and assert exact timestamps, and nothing reads hidden global state.
</details>

---

**Next:** [Chapter 13 · Notes storage that survives a crash](13-notes-storage.md)
