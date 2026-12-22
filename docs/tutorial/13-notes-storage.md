# 13 · Notes storage that survives a crash

> A four-method interface, a three-file write protocol, and a loader that can recover from a power cut in the middle of a save.

| | |
|---|---|
| **You will learn** | Ports and adapters in practice · why "just write the file" is not safe · the temp, backup and swap protocol · what survives a crash at each step · the load order and recovery · a serial write queue · how failures are injected in tests |
| **You should already know** | Chapters [10](10-app-architecture.md) and [12](12-notes-core.md) |
| **Reading time** | about 40 minutes |
| **Code touched** | `app/src/lib/notes/notes-file-store.ts`, `expo-file-ops.ts`, `app/src/test-utils/memory-file-ops.ts` |

---

## 1. The problem

The notes live in one file. Writing it looks trivial (`file.write(json)`), but consider what *can* happen halfway through that call:

- the app is killed (the user swipes it away, the OS reclaims memory),
- the phone's battery dies,
- the disk is full and the write stops short.

A plain overwrite can leave a **truncated, unparseable file**, and with it, every note the user ever wrote. The remedy is a write *protocol* that guarantees there is always at least one complete, valid copy on disk, plus a *loader* that knows how to find it.

> **Coming from C#:** this is the problem `File.Replace(source, destination, backup)` solves on Windows (an atomic swap with a backup), and why databases use write-ahead logs. Expo's `File.move` does not promise atomicity, so the app builds the guarantee itself out of ordinary file operations.

---

## 2. The seam: `FileOps`

Instead of calling Expo's file API everywhere, the store depends on a tiny type that describes *only* what it needs.

**`app/src/lib/notes/notes-file-store.ts`**

```ts
/**
 * The only file-system surface the store needs. Names are relative to the
 * notes directory. `move` overwrites the destination and rejects when the
 * source is missing.
 */
export type FileOps = {
  read(name: string): Promise<string | null>;
  write(name: string, content: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  exists(name: string): Promise<boolean>;
};
```

Four operations, all by **name** (no paths), all asynchronous. The contract is written in the comment: `read` returns `null` for "no such file" rather than throwing; `move` overwrites.

```mermaid
flowchart LR
  subgraph core["lib/notes (platform-free)"]
    store["createNotesFileStore(ops)<br/>the protocol"]
  end
  subgraph adapters["Adapters"]
    expo["createExpoFileOps()<br/>expo-file-system<br/>iPhone · iPad · Android"]
    mem["createMemoryFileOps()<br/>a Map in memory<br/>tests"]
    tauri["createTauriFileOps()<br/>Tauri fs plugin<br/>desktop shell"]
  end
  store --> ops["type FileOps"]
  expo -. "satisfies" .-> ops
  mem -. "satisfies" .-> ops
  tauri -. "satisfies" .-> ops
```

This is **ports and adapters** (hexagonal architecture): the protocol is the "domain", `FileOps` is the *port*, and each file API is an *adapter*. Two payoffs:

1. **The protocol is testable without a disk.** The tests use an in-memory adapter that can be told to fail on demand.
2. **A new platform needs one new adapter.** The desktop shell (chapters [19](19-platforms-and-desktop.md) and [27](27-the-desktop-shell.md)) did exactly that: `createTauriFileOps` replaces `createExpoFileOps`, and the safe-write logic, the repository and every screen stayed as they were.

### The real adapter

**`app/src/lib/notes/expo-file-ops.ts`**

```ts
const DIRECTORY_NAME = 'quote-notes';

/** `FileOps` over `expo-file-system`, rooted at `<documents>/quote-notes`. */
export function createExpoFileOps(): FileOps {
  const directory = new Directory(Paths.document, DIRECTORY_NAME);
  const fileFor = (name: string) => new File(directory, name);

  return {
    async read(name) {
      const file = fileFor(name);
      return file.exists ? file.text() : null;
    },

    async write(name, content) {
      if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
      const file = fileFor(name);
      file.create({ overwrite: true });
      file.write(content);
    },

    async move(from, to) {
      await fileFor(from).move(fileFor(to), { overwrite: true });
    },

    async exists(name) {
      return fileFor(name).exists;
    },
  };
}
```

| Detail | Why |
|---|---|
| `Paths.document` | The app's **Documents** directory. On iOS it is included in device backups and not exposed in the Files app; on Android, `allowBackup: true` in `app.json` lets Auto Backup restore it on a new device |
| `quote-notes/` | A subfolder so the app's files are not mixed with anything else |
| `read` returns `null` when `exists` is false | Honours the `FileOps` contract |
| `write` creates the directory lazily | The first ever save has no folder yet |
| `file.create({ overwrite: true })` then `file.write` | Create-or-truncate, then fill |
| `move(..., { overwrite: true })` | Replace the destination if present |

The functions are `async` even where the underlying call looks synchronous, so the rest of the code deals with *one* shape and an adapter for a different platform (Tauri's file API is asynchronous) can drop in unchanged.

---

## 3. The write protocol

The store never overwrites `notes.json` in place. It writes the new content *next to it*, then swaps.

**`app/src/lib/notes/notes-file-store.ts`**

```ts
export const NOTES_FILE = 'notes.json';
export const NOTES_TMP = 'notes.json.tmp';
export const NOTES_BAK = 'notes.json.bak';
```

**`app/src/lib/notes/notes-file-store.ts`**

```ts
  // The SDK does not promise an atomic move, so: write a temp file, keep the
  // previous file as .bak, then swap the temp file in. A crash at any step
  // leaves at least one file that load() can parse.
  async function writeSafely(document: NotesDocument): Promise<void> {
    await ops.write(NOTES_TMP, JSON.stringify(document, null, 2));
    if (await ops.exists(NOTES_FILE)) {
      await ops.move(NOTES_FILE, NOTES_BAK);
    }
    await ops.move(NOTES_TMP, NOTES_FILE);
  }
```

```mermaid
sequenceDiagram
  participant S as writeSafely
  participant D as disk

  Note over D: notes.json = v1
  S->>D: 1. write notes.json.tmp = v2
  Note over D: notes.json = v1 · .tmp = v2
  S->>D: 2. move notes.json → notes.json.bak
  Note over D: (no notes.json) · .bak = v1 · .tmp = v2
  S->>D: 3. move notes.json.tmp → notes.json
  Note over D: notes.json = v2 · .bak = v1
```

(`JSON.stringify(document, null, 2)` pretty-prints with two-space indentation, so the file is human-readable and diff-friendly.)

### What survives a crash at each step

This table is the whole point. "v1" is the previous complete document, "v2" the one being saved.

| The process dies… | Files left on disk | What `load()` returns | Result |
|---|---|---|---|
| **during step 1**, while writing `.tmp` | `notes.json` = v1 · `.tmp` = *partial* | `loaded`: v1. The partial `.tmp` fails strict parsing and is **set aside** as `notes.corrupt-<stamp>.tmp.json` | v1 intact; the unfinished save is lost |
| **between 1 and 2** | `notes.json` = v1 · `.tmp` = v2 (complete) | `loaded`: v1 (the first valid file wins) | v1 intact; the in-flight edit is not applied |
| **between 2 and 3** | *no* `notes.json` · `.bak` = v1 · `.tmp` = v2 | `recovered`: v2 from `.tmp`, **healed** back into `notes.json` | v2 kept |
| **after 3** | `notes.json` = v2 · `.bak` = v1 | `loaded`: v2 | v2 kept |

At every instant at least one of the three files is a complete, valid document, so a crash can lose **the edit in flight** but never **the notes already saved**. Since the autosave is debounced by 600 ms and flushed on blur, background and unmount (chapter [14](14-notes-repository-and-react.md)), the window for losing an edit is small.

---

## 4. The loader

**`app/src/lib/notes/notes-file-store.ts`**

```ts
    async load(now) {
      let loaded: { name: string; document: NotesDocument } | null = null;
      const unreadable: string[] = [];

      for (const name of [NOTES_FILE, NOTES_TMP, NOTES_BAK]) {
        let text: string | null;
        try {
          text = await ops.read(name);
        } catch {
          unreadable.push(name);
          continue;
        }
        if (text === null) continue;

        const parsed = parseDocumentText(text, { strict: true });
        if (!parsed.ok) {
          unreadable.push(name);
          continue;
        }
        if (loaded === null) loaded = { name, document: parsed.document };
      }
```

```mermaid
flowchart TD
  start(["load(now)"]) --> loop["for each of notes.json, .tmp, .bak (in that order)"]
  loop --> read{"read"}
  read -- "missing (null)" --> next["skip"]
  read -- "throws" --> bad["mark unreadable"]
  read -- "text" --> parse{"parse STRICTLY"}
  parse -- "invalid" --> bad
  parse -- "valid" --> first{"first valid so far?"}
  first -- yes --> keep["this is the one we use"]
  first -- no --> ignore["valid but not needed<br/>(left in place)"]
  loop --> done["after all three"]
  done --> aside["move every unreadable file to<br/>notes.corrupt-&lt;stamp&gt;[.tmp|.bak].json<br/>(never delete)"]
  aside --> result{"did any file load?"}
  result -- "yes, from notes.json" --> L["status: loaded"]
  result -- "yes, from .tmp or .bak" --> R["status: recovered<br/>and heal notes.json"]
  result -- "no, but some unreadable" --> U["status: unreadable<br/>start empty"]
  result -- "no files at all" --> E["status: empty<br/>(first run)"]
```

### The four outcomes

**`app/src/lib/notes/notes-file-store.ts`**

```ts
export type LoadStatus = 'empty' | 'loaded' | 'recovered' | 'unreadable';

export type LoadReport = {
  document: NotesDocument;
  status: LoadStatus;
  /** Names of unreadable files that were set aside (never deleted). */
  keptAside: string[];
};
```

| Status | Meaning | What the UI does |
|---|---|---|
| `empty` | No files exist: a first run | Nothing |
| `loaded` | `notes.json` was valid | Nothing |
| `recovered` | `notes.json` was missing or unreadable, but `.tmp` or `.bak` held a valid document | Nothing visible; the main file is healed |
| `unreadable` | Files exist but **none** parse | An alert: "Couldn't read your saved notes… A copy of the unreadable file was kept. You can import a backup from the Notes tab." (in `_layout.tsx`) |

### Setting aside, never deleting

**`app/src/lib/notes/notes-file-store.ts`**

```ts
function corruptName(name: string, stamp: string): string {
  const suffix = name === NOTES_TMP ? '.tmp' : name === NOTES_BAK ? '.bak' : '';
  return `notes.corrupt-${stamp}${suffix}.json`;
}
```

A file that cannot be parsed is **renamed**, not removed: `notes.corrupt-2026-10-11T09-00-00-000Z.json`. If something is wrong with the *parser*, or the user wants to rescue words by hand, the bytes are still there. The timestamp's `:` and `.` characters are replaced with `-` so the name is valid on every file system.

### Healing

**`app/src/lib/notes/notes-file-store.ts`**

```ts
      if (loaded !== null) {
        const status: LoadStatus = loaded.name === NOTES_FILE ? 'loaded' : 'recovered';
        if (status === 'recovered') {
          try {
            await writeSafely(loaded.document);
          } catch {
            // Repairing the main file is best effort. The notes are already in
            // hand and the copy they came from is untouched, so a failed repair
            // must not hide them (the app would start empty and its first save
            // would overwrite the only good copy). The next save rewrites it.
          }
        }
        return { document: loaded.document, status, keptAside };
      }
```

When the notes came from `.tmp` or `.bak`, the loader rewrites `notes.json` using the *same* safe protocol. The comment on the `catch` is worth reading twice: **a failed repair must not make the notes disappear.** If it did, the app would start empty, the user would type something, and the first save would overwrite the only good copy. So the repair is best effort and the notes are returned either way.

---

## 5. One write at a time

**`app/src/lib/notes/notes-file-store.ts`**

```ts
export function createNotesFileStore(ops: FileOps): NotesFileStore {
  let queue: Promise<void> = Promise.resolve();
```

**`app/src/lib/notes/notes-file-store.ts`**

```ts
    save(document) {
      const run = queue.then(() => writeSafely(document));
      queue = run.catch(() => undefined);
      return run;
    },
```

Two saves started close together must not **interleave** their three steps (save A's step 2 landing between save B's steps 1 and 3 could lose a file). So every save is chained onto a promise `queue`, which makes them run strictly one after another.

| Line | Meaning |
|---|---|
| `queue.then(() => writeSafely(document))` | "Run this after everything queued so far finishes" |
| `queue = run.catch(() => undefined)` | The *next* save waits for this one, **whether or not it failed**. A failed write must not jam the queue forever |
| `return run` | The caller still sees this save's own success or failure |

> **Coming from C#:** this is a `SemaphoreSlim(1, 1)`, or a `Channel<T>` with a single reader. JavaScript has one thread, so you do not need a lock for memory safety; you need the queue only because each save is asynchronous and *awaits* between steps.

The tests prove it: `applies queued saves in order` and `keeps accepting saves after one fails`.

---

## 6. How the tests break things on purpose

A protocol like this is only trustworthy if you can show it survives failures. The test double makes failures a one-line request.

**`app/src/test-utils/memory-file-ops.ts`**

```ts
export type MemoryFileOps = FileOps & {
  /** Current files by name. */
  files: Map<string, string>;
  /** Make the next matching operation reject. For `move`, `name` is the source. */
  failNext(operation: Operation, name?: string): void;
  /** Make the next matching operation wait until `release()` is called. */
  hold(operation: Operation, name?: string): { release(): void };
};
```

`createMemoryFileOps(initial)` is a `Map<string, string>` pretending to be a disk, plus two controls:

- **`failNext('move', NOTES_FILE)`** makes the *next* move of that file reject, simulating a crash at that step.
- **`hold('write')`** pauses an operation until you call `release()`, letting a test interleave other work at a precise moment.

These tests live in `notes-file-store.contract.ts`, inside a function that takes a `makeOps` factory, so that every adapter can run the same suite: `notes-file-store.test.ts` calls it with `createMemoryFileOps`, and `tauri-file-ops.test.ts` calls it with the desktop adapter over a fake of Tauri's file plugin (`fake-tauri-fs.ts`). Any other `FileOps` adapter would run it the same way. (In the excerpts below, `makeOps()` is `createMemoryFileOps()` when that file runs it.)

Here is the central safety test, parameterised over every step of the protocol:

**`app/src/lib/notes/notes-file-store.contract.ts`**

```ts
  const steps: [string, 'write' | 'exists' | 'move', string][] = [
    ['writing the temp file', 'write', NOTES_TMP],
    ['checking for the current file', 'exists', NOTES_FILE],
    ['moving the current file to .bak', 'move', NOTES_FILE],
    ['moving the temp file into place', 'move', NOTES_TMP],
  ];

  it.each(steps)(
    'a failure while %s still leaves the previous notes loadable',
    async (_label, operation, name) => {
      const ops = makeOps();
      const store = createNotesFileStore(ops);
      await store.save(documentWith('v1'));

      ops.failNext(operation, name);
      await expect(store.save(documentWith('v2'))).rejects.toThrow('injected');

      const report = await createNotesFileStore(ops).load(NOW);
      expect(['v1', 'v2']).toContain(report.document.notes[0].text);
    }
  );
```

For each of the four steps: save v1, make exactly that step fail while saving v2, then load with a **fresh store** (as after an app restart) and assert the notes are *either* v1 or v2, never lost and never corrupt. A failing step is the in-process equivalent of the app dying at that point.

The recovery scenarios are explicit too, for example:

**`app/src/lib/notes/notes-file-store.contract.ts`**

```ts
  it('falls back to notes.json.bak when notes.json is unreadable, keeping the unreadable file aside', async () => {
    const ops = makeOps({
      [NOTES_FILE]: '{ truncated',
      [NOTES_BAK]: serialized('previous'),
    });

    const report = await createNotesFileStore(ops).load(NOW);

    expect(report.status).toBe('recovered');
    expect(report.document.notes[0].text).toBe('previous');
    expect(report.keptAside).toEqual([`notes.corrupt-${STAMP}.json`]);
```

---

## 7. What this does and does not guarantee

| | |
|---|---|
| **Guaranteed** | At least one complete valid document survives a crash at any step of a save; unreadable files are never deleted; a failed repair never hides notes; saves never interleave |
| **Not guaranteed** | Durability *before* the debounce fires: text typed in the last few hundred milliseconds can be lost if the process dies at once (flush-on-blur and on background narrow this); the **in-flight** edit when a crash lands before step 3 |
| **Not attempted** | Encryption (the file is plain JSON in the app sandbox), multi-device sync, a transaction log, deletion tombstones |

---

## Recap

- The store depends on a four-method `FileOps` port; Expo, memory and Tauri adapters satisfy it.
- A save is **write `.tmp` → move `notes.json` to `.bak` → move `.tmp` to `notes.json`**, so a valid copy always exists.
- Load reads `notes.json`, `.tmp`, `.bak` in order, parses strictly, uses the first valid one, sets unreadable ones aside, and heals the main file best-effort.
- Four load statuses: `empty`, `loaded`, `recovered`, `unreadable`.
- Saves go through a promise queue so they cannot interleave; a failure does not jam it.
- Tests inject a failure at each step with `failNext`.

## Check yourself

<details>
<summary>1. The app is killed after step 2 of a save (<code>notes.json</code> moved to <code>.bak</code>, <code>.tmp</code> not yet moved in). What does the next launch show?</summary>

The new version. `notes.json` is missing, `.tmp` holds the complete v2, so `load()` reports `recovered`, returns v2 and writes it back to `notes.json`.
</details>

<details>
<summary>2. Why are unreadable files renamed instead of deleted?</summary>

So a bug in the app, or a user rescuing words by hand, can still recover the bytes. Deleting would turn a recoverable problem into permanent loss.
</details>

<details>
<summary>3. What would go wrong if <code>queue</code> were assigned <code>run</code> instead of <code>run.catch(() =&gt; undefined)</code>?</summary>

After one failed save, `queue` would be a rejected promise. Every later `queue.then(…)` would skip its callback and reject too, so *no* further save could ever succeed.
</details>

<details>
<summary>4. How would you support notes on a platform whose file API is different?</summary>

Write one new adapter that satisfies `FileOps` (read, write, move, exists) and pass it to `createNotesFileStore`. The protocol, the repository and the screens do not change.
</details>

---

**Next:** [Chapter 14 · The notes repository and how React sees it](14-notes-repository-and-react.md)
