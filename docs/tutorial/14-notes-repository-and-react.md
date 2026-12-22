# 14 · The notes repository and how React sees it

> The one object that holds the notes in memory, saves them with a debounce, tells everyone when something changed, and the React hook that listens.

| | |
|---|---|
| **You will learn** | What the repository owns · state kept in a closure · the autosave pipeline: debounce, dirty flag, serial writes · the save-state machine · how import stays atomic · the observer pattern · `useSyncExternalStore` and why the React Compiler needs it |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md), [12](12-notes-core.md) and [13](13-notes-storage.md) |
| **Reading time** | about 45 minutes |
| **Code touched** | `app/src/lib/notes/notes-repository.ts`, `app/src/hooks/use-note.ts`, `use-notes-list.ts`, `lib/notes/notes-context.tsx`, `lib/notes/index.ts` |

---

## 1. The repository's job

```mermaid
flowchart LR
  ui["Screens and hooks<br/>(React)"] <-->|"get / save / remove<br/>subscribe"| repo
  subgraph repo["NotesRepository (one instance)"]
    mem["document<br/>(in memory)"]
    sched["debounce +<br/>write chain"]
    pubsub["listeners"]
  end
  repo -->|"save / load"| store["NotesFileStore<br/>(chapter 13)"]
  core["notes-core<br/>pure rules (chapter 12)"] --> repo
```

It sits between the screens and the disk and owns four things:

| Responsibility | How |
|---|---|
| **The truth, in memory** | One `document` variable. Reads are synchronous and instant |
| **When to write** | A 600 ms debounce, a dirty flag, a serial chain of writes |
| **What the UI should say** | A `saveState` (`idle`, `saving`, `saved`, `error`) |
| **Telling the UI** | A set of listeners called after every observable change |

It is **one object for the whole app**, created once in `lib/notes/index.ts` and shared through React Context.

---

## 2. Its public face

**`app/src/lib/notes/notes-repository.ts`**

```ts
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export type NotesRepository = {
  /** Reads the notes from disk. Call once at startup, before rendering screens. */
  load(): Promise<LoadReport>;
  getNote(quoteUuid: string): Note | undefined;
  /** Most recently edited first. The same array until a note changes. */
  listNotes(): readonly Note[];
  /** Updates memory now and writes to disk after the debounce. Whitespace-only text removes the note. */
  saveNote(quote: QuoteRef, text: string): void;
  removeNote(quoteUuid: string): Promise<void>;
  /** Writes any pending change now and waits for in-flight writes. */
  flush(): Promise<void>;
  exportDocument(): ExportedDocument;
  /** `skipped` is the validation step's count of rejected entries; it is passed through to the result. */
  importDocument(incoming: NotesDocument, skipped: number): Promise<MergeCounts>;
  getSaveState(): SaveState;
  /** Calls `listener` after every observable change, to a note or to the save state. */
  subscribe(listener: () => void): () => void;
};
```

Read the signatures for what they promise:

| Member | Sync or async | Notes |
|---|---|---|
| `getNote`, `listNotes`, `getSaveState` | **sync** | Answered from memory, so a component can read them while rendering |
| `saveNote` | **sync** (returns `void`) | Updates memory *now*; the disk write is scheduled |
| `removeNote`, `flush`, `importDocument`, `load` | async | They involve the disk |
| `subscribe` | sync | Returns an **unsubscribe function** (like RxJS `subscribe` returning a `Subscription`) |

---

## 3. A factory and a closure

**`app/src/lib/notes/notes-repository.ts`**

```ts
export function createNotesRepository({
  store,
  now = () => new Date(),
  debounceMs = 600,
}: NotesRepositoryOptions): NotesRepository {
  let document: NotesDocument = emptyDocument();
  let sorted: { source: NotesDocument; notes: readonly Note[] } | null = null;
  let saveState: SaveState = 'idle';
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let chain: Promise<void> = Promise.resolve();
  const listeners = new Set<() => void>();
```

There is no class. `createNotesRepository` is a **factory function**: it declares some `let` variables and returns an object whose methods **close over** them. Those variables are the object's private state, unreachable from outside except through the returned methods.

| Concept | C# | Here |
|---|---|---|
| Private fields | `private NotesDocument _document;` | `let document` inside the factory |
| Constructor injection | `public NotesRepository(IStore store, Func<DateTime> now, TimeSpan debounce)` | the destructured **options** parameter, with defaults `now = () => new Date()`, `debounceMs = 600` |
| Methods | instance methods | functions in the returned object literal |
| `new NotesRepository(...)` | | `createNotesRepository({ store })` |

> **Why not a class?** No reason except style: closures keep state private without `private` keywords and avoid `this` binding bugs (passing `repository.subscribe` to React would break a class method that uses `this`). Everything here could be a class.

### The variables, one by one

| Variable | Holds | Why it exists |
|---|---|---|
| `document` | The current immutable `NotesDocument` | The truth |
| `sorted` | A cached sorted list *and the document it was built from* | So `listNotes()` returns the **same array** until the document changes (section 6) |
| `saveState` | `'idle' \| 'saving' \| 'saved' \| 'error'` | Drives the "Saving… / Saved ✓" label |
| `dirty` | "memory differs from disk" | Lets `persist` skip pointless writes |
| `timer` | The pending debounce timeout | To restart or cancel it |
| `chain` | A promise representing the last scheduled write | So writes run one at a time |
| `listeners` | A `Set` of callbacks | The observer list |

---

## 4. The autosave pipeline

### 4.1 Typing

**`app/src/lib/notes/notes-repository.ts`**

```ts
    saveNote(quote, text) {
      const next = upsertNote(document, quote, text, now());
      if (next === document) return;
      markDirty(next);
      clearTimer();
      timer = setTimeout(() => {
        void persist();
      }, debounceMs);
    },
```

Every keystroke calls this. In order:

1. **Compute the new document** with the pure core. `now()` is injected (tests pass a fixed clock).
2. **If nothing changed** (`next === document`), stop: no notification, no write.
3. `markDirty(next)`: replace the in-memory document, set `dirty`, set `saveState = 'saving'`, and notify.
4. **Restart the debounce timer**: cancel any pending one and start a fresh 600 ms countdown.

```mermaid
sequenceDiagram
  participant U as User typing
  participant R as Repository
  participant T as Timer (600 ms)
  participant F as File store

  U->>R: saveNote("H")
  R->>R: memory updated, state = saving, notify
  R->>T: start 600 ms
  U->>R: saveNote("He")
  R->>T: cancel, restart 600 ms
  U->>R: saveNote("Hel")
  R->>T: cancel, restart 600 ms
  Note over T: 600 ms of silence
  T->>R: fire
  R->>F: save(document with "Hel")
  F-->>R: ok
  R->>R: state = saved, notify
```

Three keystrokes, **one** write: that is a *debounce*. It is why typing never waits on the disk and why the file is not rewritten on every character. (A test pins this: "writes once, with the latest text, when typing continues inside the debounce window".)

### 4.2 Writing

**`app/src/lib/notes/notes-repository.ts`**

```ts
  // Saves run one after another so a write never starts before the previous
  // one finished; each run writes whatever the document is when it starts.
  function persist(): Promise<void> {
    clearTimer();
    chain = chain.then(async () => {
      if (!dirty) return;
      const snapshot = document;
      dirty = false;
      saveState = 'saving';
      emit();
      try {
        await store.save(snapshot);
        // An edit made while this write was running keeps the state at 'saving'.
        if (!dirty) {
          saveState = 'saved';
          emit();
        }
      } catch {
        dirty = true;
        saveState = 'error';
        emit();
      }
    });
    return chain;
  }
```

This is the subtle part, so line by line:

| Line | What it guards |
|---|---|
| `chain = chain.then(async () => { … })` | Serialises writes: this one starts only after the previous finished |
| `if (!dirty) return;` | Nothing changed since the last write, so do nothing (this is what makes `flush()` cheap and safe to over-call) |
| `const snapshot = document; dirty = false;` | Capture **what we are about to write** and clear the flag *before* the `await`, so an edit made *during* the write marks it dirty again |
| `await store.save(snapshot)` | The slow part. The user can keep typing meanwhile |
| `if (!dirty) { saveState = 'saved' }` | Only claim "Saved ✓" if **no new edit** arrived while writing. Otherwise stay at `'saving'`; the debounce timer started by that edit will write again |
| `catch { dirty = true; saveState = 'error' }` | A failed write re-flags the document as dirty so the next attempt retries it, and tells the UI |

> [!IMPORTANT]
> `snapshot = document` and `dirty = false` happen **before** `await`. That ordering is the entire correctness argument: anything that happens during the write sets `dirty` again and is picked up by the next write. A test ("keeps edits made while a save is in flight") pins it.

### 4.3 The save-state machine

```mermaid
stateDiagram-v2
  [*] --> idle: load()
  idle --> saving: saveNote / removeNote
  saving --> saving: another edit (timer restarts)
  saving --> saved: write finished,<br/>no newer edit
  saving --> error: write failed
  saved --> saving: edit
  error --> saving: edit, flush(), or tap "Retry"
```

| State | UI label (from `NotesPanel`) |
|---|---|
| `idle` | nothing, or "Saved ✓" if the quote already has a note |
| `saving` | "Saving…" |
| `saved` | "Saved ✓" |
| `error` | "Couldn't save · Retry" (tappable; calls `flush()`) |

### 4.4 Removing, flushing, loading

**`app/src/lib/notes/notes-repository.ts`**

```ts
    async removeNote(quoteUuid) {
      const next = removeNoteFrom(document, quoteUuid);
      if (next === document) return;
      markDirty(next);
      await persist();
    },

    flush() {
      return persist();
    },
```

- **`removeNote` persists at once**: no debounce. Deleting is a deliberate, confirmed action.
- **`flush()`** is `persist()`: "write whatever is pending *now* and let in-flight writes finish." It is called on blur, on **app backgrounding**, on **unmount**, on **Save**, before **export** and before **import**, so edits inside the debounce window are never left behind.

**`app/src/lib/notes/notes-repository.ts`**

```ts
    async load() {
      const report = await store.load(now());
      document = report.document;
      dirty = false;
      saveState = 'idle';
      emit();
      return report;
    },
```

`load` is called **once**, by the root layout, before any screen renders (chapter [9](09-routing.md)).

---

## 5. Import, atomically

**`app/src/lib/notes/notes-repository.ts`**

```ts
    async importDocument(incoming, skipped) {
      await persist();
      const merged = mergeDocuments(document, incoming);
      if (merged.counts.added + merged.counts.updated > 0) {
        // Save first: if the write fails the in-memory notes stay untouched.
        await store.save(merged.document);
        document = merged.document;
        emit();
      }
      return { ...merged.counts, skipped };
    },
```

| Step | Why |
|---|---|
| `await persist()` | Flush any typed-but-unsaved edit first, so the merge sees the latest local text and cannot overwrite it |
| `mergeDocuments(document, incoming)` | The pure rule (chapter [12](12-notes-core.md)), computed entirely in memory |
| `if (added + updated > 0)` | If the import changes nothing, **do not touch the file** (a test pins it) |
| `await store.save(...)` **then** `document = …` | **Write-then-commit**: if the write throws, memory is still the old document, so screen and disk never disagree |
| `{ ...merged.counts, skipped }` | Adds the validation step's skipped count (chapter [12](12-notes-core.md), section 5.4) |

Note it does not go through `markDirty`/`saveState`: an import is its own atomic operation with its own success or failure, reported to the caller.

---

## 6. Keeping snapshots stable

**`app/src/lib/notes/notes-repository.ts`**

```ts
    listNotes() {
      // Re-sorted only when the document is replaced, so callers (and
      // useSyncExternalStore) see an unchanged list as the same array.
      if (sorted === null || sorted.source !== document) {
        sorted = { source: document, notes: sortedNotes(document) };
      }
      return sorted.notes;
    },
```

`sortedNotes` builds a **new array** every call. If `listNotes()` did that, React would see "a different list" on every check and re-render forever. The cache is keyed on **the identity of `document`**: while the document object is the same, the same sorted array is returned. This is the "stable snapshot" requirement of `useSyncExternalStore`, and a test ("hands out the same list until a note changes, even as the save state moves on") pins it.

---

## 7. Observers: `subscribe` and `emit`

**`app/src/lib/notes/notes-repository.ts`**

```ts
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
```

**`app/src/lib/notes/notes-repository.ts`**

```ts
  function emit() {
    listeners.forEach((listener) => listener());
  }
```

The classic **observer pattern** in nine lines. A listener is called with *no data*: "something changed, go and look". It is deliberately dumb; the consumer asks the repository for what it needs.

| RxJS | This repository |
|---|---|
| `subject.subscribe(next)` returns a `Subscription` | `subscribe(listener)` returns an unsubscribe **function** |
| `subject.next(value)` pushes a value | `emit()` pushes *nothing*; listeners **pull** with `getNote()` etc. |
| `BehaviorSubject.value` | `getNote()`, `getSaveState()`, `listNotes()` |
| `async` pipe | `useSyncExternalStore` (next section) |

---

## 8. React side: `useSyncExternalStore`

Components need to **re-render when the repository changes**. React provides exactly one hook for subscribing to an external mutable store safely:

```ts
const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
```

| Argument | Contract |
|---|---|
| `subscribe(callback)` | Register `callback` to be called on change; return an unsubscribe function. Must have a **stable identity** |
| `getSnapshot()` | Return the current value. Must return the **same value** (by `Object.is`) when nothing changed |
| `getServerSnapshot()` | Used when rendering without a client (the static web export). Same function here |

React calls `getSnapshot()` while rendering and again after each notification; if the value changed, it re-renders. Doing it through this hook (rather than `useState` + `useEffect`) avoids "**tearing**": two components showing *different* versions of the same store during one render.

### The three hooks

**`app/src/hooks/use-note.ts`**

```ts
export function useNote(quote: QuoteRef): {
  note: Note | undefined;
  saveState: SaveState;
  save: (text: string) => void;
  remove: () => Promise<void>;
  flush: () => Promise<void>;
} {
  const repository = useNotesRepository();
  const { uuid, text: quoteText, author, publishedOn } = quote;

  const readNote = () => repository.getNote(uuid);
  const note = useSyncExternalStore(repository.subscribe, readNote, readNote);
  const saveState = useSyncExternalStore(
    repository.subscribe,
    repository.getSaveState,
    repository.getSaveState
  );
```

`useNote(quote)` reads the note for one quote and the global save state, and hands back *bound actions* (`save`, `remove`, `flush`) so a component never touches the repository directly:

**`app/src/hooks/use-note.ts`**

```ts
  const save = useCallback(
    (text: string) => repository.saveNote({ uuid, text: quoteText, author, publishedOn }, text),
    [repository, uuid, quoteText, author, publishedOn]
  );
  const remove = useCallback(() => repository.removeNote(uuid), [repository, uuid]);
  const flush = useCallback(() => repository.flush(), [repository]);
```

**`app/src/hooks/use-notes-list.ts`**

```ts
export function useNotesList(): readonly Note[] {
  const repository = useNotesRepository();
  // The repository returns the same array until a note changes, which is what
  // useSyncExternalStore needs from a snapshot.
  return useSyncExternalStore(repository.subscribe, repository.listNotes, repository.listNotes);
}
```

| Hook | Used by | Reads |
|---|---|---|
| `useNote(quote)` | the quote screen's notes area, the feather dot | one note + save state + actions |
| `useStoredNote(uuid)` | the note screen (only has the uuid) | one note |
| `useNotesList()` | the Notes tab | all notes, sorted |

### Why not just call `repository.getNote()` in render?

The comment at the top of the file says it:

**`app/src/hooks/use-note.ts`**

```ts
// These hooks subscribe to the values themselves rather than to a change
// counter. The React Compiler caches whatever a component reads from the
// repository while rendering, so only a value returned by useSyncExternalStore
// is known to change over time.
```

This app enables the **React Compiler**, which memoises render results based on what a component *reads*. A component that called `repository.getNote(uuid)` directly would be read as "depends on `repository` and `uuid`, neither of which changed", and the compiler could return the cached note forever. Going through `useSyncExternalStore` tells React "this value can change; re-read it on every notification". This is not hypothetical: an earlier version subscribed to a *version counter* and read the values during render, and **on a device the save status, "Delete note" and the notes list never updated**. The fix (commit `af3de72`, "keep note hooks current under the React Compiler") switched to subscribing to the values, and also made Jest compile the app's code with the React Compiler so that this class of bug fails in a test instead of only on a phone (chapter [20](20-testing-the-app.md)).

---

## 9. One keystroke, all the way round

```mermaid
sequenceDiagram
  autonumber
  actor U as You
  participant TI as TextInput<br/>(NotesPanel)
  participant H as useNote hook
  participant R as NotesRepository
  participant C as notes-core
  participant F as NotesFileStore
  participant D as notes.json

  U->>TI: types "a"
  TI->>TI: onChangeText: setDraft(text)  (drawn at once)
  TI->>H: save(text)
  H->>R: saveNote(quote, text)
  R->>C: upsertNote(document, quote, text, now)
  C-->>R: new NotesDocument (or the same one)
  R->>R: markDirty, state = saving, emit()
  R-->>TI: listeners notified, status label re-renders "Saving…"
  Note over R: 600 ms of quiet
  R->>F: save(snapshot)
  F->>D: write .tmp, move, move (chapter 13)
  F-->>R: done
  R->>R: state = saved, emit()
  R-->>TI: status label re-renders "Saved ✓"
```

Two **separate** updates reach the screen: `setDraft` makes the letter appear *immediately* (local component state), and the repository's `emit()` updates the status label and any other screen showing the same note. Keeping those apart is why typing feels instant regardless of storage speed.

---

## 10. Testing it

The repository tests use **fake timers**, so "600 ms later" takes no real time:

**`app/src/lib/notes/notes-repository.test.ts`**

```ts
  it('exposes a saved note immediately and persists it after the debounce', async () => {
    const { repository, ops } = createTestRepository();
    await repository.load();

    repository.saveNote(QUOTE, 'A thought');

    expect(repository.getNote(QUOTE.uuid)?.text).toBe('A thought');
    expect(repository.getSaveState()).toBe('saving');
    expect(persisted(ops)).toBeNull();

    await jest.advanceTimersByTimeAsync(600);

    expect(persisted(ops).notes[0].text).toBe('A thought');
    expect(repository.getSaveState()).toBe('saved');
  });
```

| Notable scenarios (18 tests) | |
|---|---|
| typing inside the window → **one** write | `writes once, with the latest text…` |
| edits during an in-flight write are kept | `keeps edits made while a save is in flight` |
| write failure → `error`, text kept, recovers on next flush | `reports an error when a write fails…` |
| import fails to save → memory untouched | `changes nothing in memory when saving the merged result fails` |
| import changes nothing → no file write | `does not rewrite the file when the import changes nothing` |
| a note that its own strict load would refuse is never persisted | `never persists a note that its own strict load would refuse` |

`createTestRepository()` wires the **real** repository and **real** file store to the in-memory `FileOps`, so these are integration tests of the whole notes engine with no mocks.

---

## 11. Compare with Angular

| Angular | Here |
|---|---|
| `@Injectable({ providedIn: 'root' }) class NotesService` | `createNotesRepository(...)` called once in `lib/notes/index.ts` |
| `private notes$ = new BehaviorSubject<Note[]>([])` | `let document`, plus `listeners` and `emit()` |
| `debounceTime(600)` + `switchMap(save)` | `setTimeout` restarted per keystroke + a promise `chain` |
| `notes$ \| async` in a template | `useNotesList()` |
| `service.notes$.pipe(map(n => n.find(...)))` | `useNote(quote)` → `getNote(uuid)` |
| `NgZone` / `markForCheck()` | none: `emit()` + `useSyncExternalStore` |
| Providing the service in a module | `<NotesProvider repository={…}>` in the root layout |

---

## Recap

- The repository is the in-memory source of truth, built by a factory function whose variables are private by closure.
- `saveNote` updates memory instantly and schedules a debounced, serialised, dirty-flag-guarded write; `flush()` forces it; `removeNote` writes at once.
- `snapshot = document; dirty = false` before `await` is what makes concurrent edits safe; `saved` is only claimed if nothing newer arrived.
- Import is write-then-commit, so memory and disk cannot disagree.
- React reads the repository with `useSyncExternalStore`; snapshots must be stable, which is why `listNotes()` is memoised on the document's identity.
- The React Compiler is the reason the hooks subscribe to values rather than to a counter.

## Check yourself

<details>
<summary>1. The user types, and 300 ms later switches to another app. Is the text saved?</summary>

Yes. `NotesPanel` listens to `AppState` and calls `flush()` when the app leaves the foreground, which runs `persist()` immediately instead of waiting for the debounce.
</details>

<details>
<summary>2. Why does <code>persist</code> check <code>if (!dirty) { saveState = 'saved' }</code> after the write?</summary>

If the user edited again *during* the write, `dirty` is true again and a newer write is pending. Claiming "Saved ✓" would be false, so the state stays `saving` until that write completes.
</details>

<details>
<summary>3. What would happen if <code>listNotes()</code> returned <code>sortedNotes(document)</code> directly?</summary>

A new array on every call. `useSyncExternalStore` would see a changed snapshot on every check and re-render in a loop (React warns "The result of getSnapshot should be cached").
</details>

<details>
<summary>4. Why does <code>importDocument</code> call <code>store.save</code> <em>before</em> assigning <code>document</code>?</summary>

So a failed write leaves memory unchanged. Assigning first would show the user merged notes that are not on disk, and they would vanish on the next restart.
</details>

---

**Next:** [Chapter 15 · Backing up notes: export and import](15-notes-backup.md)
