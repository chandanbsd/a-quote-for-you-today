# 15 · Backing up notes: export and import

> "Sync" in this app means a file you carry yourself. This chapter follows an export to the share sheet and an import back through validation, merge and a plain-language result.

| | |
|---|---|
| **You will learn** | Why export/import exists instead of a cloud · the `BackupDeps` port · the export and import flows step by step · outcome types and exhaustive message maps · how the Notes tab wires it up · what can go wrong and what the user is told |
| **You should already know** | Chapters [12](12-notes-core.md) to [14](14-notes-repository-and-react.md) |
| **Reading time** | about 30 minutes |
| **Code touched** | `app/src/lib/notes/notes-backup.ts`, `expo-backup-deps.ts`, `tauri-backup-deps.ts`, `app/src/app/(tabs)/notes/index.tsx` |

---

## 1. Why a file, and not iCloud or an account

The design (D1 in the notes spec) is explicit: **no accounts, no cloud APIs, no automatic sync.** Two mechanisms protect notes instead:

| Mechanism | Who triggers it | What it covers |
|---|---|---|
| **The OS's device backup** (iCloud Backup, Android Auto Backup) | Automatic | Restoring a *device*: the notes file is in the app's Documents folder |
| **Export / import** a JSON file | The user | Moving to another platform, reinstalling the app, keeping a copy anywhere |

The second exists because of a platform fact recorded in the spec: on iOS, deleting and reinstalling the app does **not** restore its data from an iCloud Backup, only restoring the whole device does. A file the user saved to Files, iCloud Drive or Google Drive is the portable escape hatch, and it works between iPhone, iPad and Android because the export format *is* the storage format (chapter [12](12-notes-core.md)).

---

## 2. The port: `BackupDeps`

As with file storage, the logic never touches the platform directly. It is handed an object describing what it needs.

**`app/src/lib/notes/notes-backup.ts`**

```ts
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

/** The platform pieces export and import need, injected so the flow is testable. */
export type BackupDeps = {
  /** Writes a temporary file and returns its URI. */
  writeCacheFile(name: string, content: string): Promise<string>;
  isShareAvailable(): Promise<boolean>;
  share(uri: string): Promise<void>;
  pickJsonFile(): Promise<
    { canceled: true } | { canceled: false; size: number; text(): Promise<string> }
  >;
};
```

| Capability | Real implementation | In a test |
|---|---|---|
| `writeCacheFile` | Writes to `Paths.cache` with `expo-file-system` | Records the name and content |
| `isShareAvailable` | `Sharing.isAvailableAsync()` | `async () => true` or `false` |
| `share` | Opens the OS share sheet | Records the URI |
| `pickJsonFile` | Opens the system document picker | Returns `canceled` or a fake file |

Note `pickJsonFile`'s return type: a **tagged union** on `canceled`. A picked file offers only its `size` and a lazy `text()`, so the engine can check the size *before* reading it.

---

## 3. Export

### 3.1 The flow

**`app/src/lib/notes/notes-backup.ts`**

```ts
export function exportFileName(exportedAt: Date): string {
  return `my-quote-notes-${exportedAt.toISOString().slice(0, 10)}.json`;
}

export type ExportFailure = 'empty' | 'share-unavailable';

export type ExportOutcome = { ok: true; fileName: string } | { ok: false; reason: ExportFailure };

export async function exportNotes(
  repository: NotesRepository,
  deps: BackupDeps
): Promise<ExportOutcome> {
  // Include edits still waiting for the autosave debounce.
  await repository.flush();
  const document = repository.exportDocument();

  if (document.notes.length === 0) return { ok: false, reason: 'empty' };
  if (!(await deps.isShareAvailable())) return { ok: false, reason: 'share-unavailable' };

  const fileName = exportFileName(new Date(document.exportedAt));
  const uri = await deps.writeCacheFile(fileName, JSON.stringify(document, null, 2));
  await deps.share(uri);
  return { ok: true, fileName };
}
```

```mermaid
sequenceDiagram
  autonumber
  actor U as You
  participant N as Notes tab
  participant E as exportNotes
  participant R as NotesRepository
  participant D as BackupDeps
  participant OS as Share sheet

  U->>N: taps Export
  N->>E: exportNotes(repository, deps)
  E->>R: flush()   (pending edits reach the document)
  E->>R: exportDocument()
  R-->>E: document + exportedAt
  alt no notes
    E-->>N: { ok: false, reason: "empty" }
  else sharing unavailable
    E-->>N: { ok: false, reason: "share-unavailable" }
  else
    E->>D: writeCacheFile("my-quote-notes-2026-10-11.json", json)
    D-->>E: file:///…/cache/my-quote-notes-2026-10-11.json
    E->>D: share(uri)
    D->>OS: present "Export notes"
    E-->>N: { ok: true, fileName }
  end
```

Things to notice:

| Detail | Why |
|---|---|
| **`await repository.flush()` first** | An edit typed a moment ago may still be in the debounce window. Without it the export would be missing the latest words |
| `exportDocument()` stamps **`exportedAt`** | Written *only* into exported files; ignored on import |
| The file goes to the **cache** directory | It is a temporary courier file; the OS may clear it. The local data is not modified by exporting |
| The name includes the **UTC date** | `my-quote-notes-2026-10-11.json`. A test pins that a 23:59 UTC export is still dated that day |
| `JSON.stringify(document, null, 2)` | Pretty-printed so a person (or a diff tool) can read it |
| It **returns** an outcome, never throws for expected cases | The caller switches on `ok` |

### 3.2 The real dependencies

**`app/src/lib/notes/expo-backup-deps.ts`**

```ts
    async writeCacheFile(name, content) {
      const file = new File(Paths.cache, name);
      file.create({ overwrite: true });
      file.write(content);
      return file.uri;
    },

    isShareAvailable: () => Sharing.isAvailableAsync(),

    async share(uri) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
        dialogTitle: 'Export notes',
      });
    },
```

`shareAsync` takes the three hints each platform wants: a **MIME type** (`application/json`, used on Android), a **UTI** (`public.json`, Apple's type identifier), and a dialog title. The share sheet lets the user pick Files, iCloud Drive, Google Drive, Mail, AirDrop…, so the app needs no integration with any of them.

---

## 4. Import

### 4.1 The flow

**`app/src/lib/notes/notes-backup.ts`**

```ts
export type ImportFailure = RefusalReason | 'too-large' | 'unreadable-file' | 'save-failed';

export type ImportOutcome =
  | { ok: true; summary: MergeCounts }
  | { ok: false; reason: 'canceled' }
  | { ok: false; reason: ImportFailure };
```

**`app/src/lib/notes/notes-backup.ts`**

```ts
export async function importNotes(
  repository: NotesRepository,
  deps: BackupDeps
): Promise<ImportOutcome> {
  const picked = await deps.pickJsonFile();
  if (picked.canceled) return { ok: false, reason: 'canceled' };
  if (picked.size > MAX_IMPORT_BYTES) return { ok: false, reason: 'too-large' };

  let text: string;
  try {
    text = await picked.text();
  } catch {
    return { ok: false, reason: 'unreadable-file' };
  }

  const parsed = parseDocumentText(text);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };

  try {
    const summary = await repository.importDocument(parsed.document, parsed.skipped);
    return { ok: true, summary };
  } catch {
    return { ok: false, reason: 'save-failed' };
  }
}
```

```mermaid
flowchart TD
  pick["pickJsonFile()"] --> c{"canceled?"}
  c -- yes --> r0["canceled<br/>(no message shown)"]
  c -- no --> s{"size over 10 MB?"}
  s -- yes --> r1["too-large<br/>(file is NOT read)"]
  s -- no --> t["read text"]
  t -- throws --> r2["unreadable-file"]
  t -- ok --> p["parseDocumentText (lenient)"]
  p -- refused --> r3["not-json · not-an-object · wrong-app ·<br/>bad-version · newer-version · bad-notes"]
  p -- ok --> m["repository.importDocument"]
  m -- throws --> r4["save-failed<br/>(memory untouched)"]
  m -- ok --> done["ok: counts added / updated / unchanged / skipped"]
```

The pipeline is a series of **guards that each bail out early with a reason code**, ordered so the cheapest check comes first: size is checked before the file is even read. Nothing here shows UI; it only *classifies*.

### 4.2 Why `ImportFailure` is a union of unions

`RefusalReason` came from the parser (chapter [12](12-notes-core.md)); `too-large`, `unreadable-file` and `save-failed` are added by this layer. `canceled` is separate on purpose: a user dismissing the picker is not a *failure* and shows no alert.

### 4.3 Android picks files differently

**`app/src/lib/notes/expo-backup-deps.ts`**

```ts
// Android document providers often label a .json file text/plain or
// application/octet-stream, which would hide the backup from a picker that
// asks only for application/json. Import is the only way to restore, and the
// content is validated either way. iOS derives the type from the extension.
function backupMimeTypes(): string | string[] {
  return Platform.OS === 'android'
    ? ['application/json', 'text/plain', 'application/octet-stream']
    : 'application/json';
}
```

This is a product of a real-world trap: Android cloud providers often label `.json` files as `text/plain`, and the picker would then **hide the user's own backup**. Since import is the only way to restore, the picker is made permissive, and safety comes from validation, not from the file type. (A test pins that Android users can pick such files.)

---

## 5. Turning outcomes into words

The engine returns *codes*; the wording lives in one place, and TypeScript guarantees nothing is missed.

**`app/src/lib/notes/notes-backup.ts`**

```ts
const IMPORT_FAILURE_MESSAGES: Record<ImportFailure, string> = {
  'not-json': "That file isn't valid JSON, so it can't be a notes backup.",
  'not-an-object': "That file doesn't look like a notes backup.",
  'wrong-app': "That file wasn't exported from this app.",
  'bad-version': "That file's format version isn't recognised.",
  'newer-version':
    'That backup was made by a newer version of the app. Update the app and try again.',
  'bad-notes': "That file doesn't contain a list of notes.",
  'invalid-entry': 'That file contains entries that could not be read.',
  'too-large': 'That file is larger than 10 MB, which is more than a notes backup should be.',
  'unreadable-file': "That file couldn't be read.",
  'save-failed': "The notes couldn't be saved, so nothing was changed.",
};
```

> [!TIP]
> **`Record<ImportFailure, string>` is an exhaustiveness check.** `Record<K, V>` requires an entry for *every* member of the union `K`. Add a new reason to `RefusalReason` (say `'too-many-notes'`) and this file **stops compiling** until you write its message. That is the TypeScript counterpart of a C# `switch` expression over an enum with no default arm.

The remaining helpers:

**`app/src/lib/notes/notes-backup.ts`**

```ts
export function describeExportFailure(reason: ExportFailure): string {
  return reason === 'empty'
    ? "You don't have any notes to export yet."
    : "Sharing isn't available on this device.";
}

export function formatImportSummary(counts: MergeCounts): string {
  return `${counts.added} added · ${counts.updated} updated · ${counts.unchanged} unchanged · ${counts.skipped} skipped`;
}
```

---

## 6. Wiring into the Notes tab

The route file connects the engine to the real world and to `showAlert`, the app's own `Alert.alert`. React Native's `Alert` does nothing on web, and the desktop window reports itself as web, so `lib/show-alert.ts` calls `Alert.alert` everywhere except inside the desktop shell, where `lib/tauri-alert.ts` shows the system's message and question dialogs instead.

**`app/src/app/(tabs)/notes/index.tsx`**

```tsx
  const router = useRouter();
  const notes = useNotesList();
  const repository = useNotesRepository();
  // The desktop window has dialogs, not a share sheet.
  const backupDeps = useMemo(
    () => (isDesktopShell() ? createTauriBackupDeps() : createExpoBackupDeps()),
    []
  );
```

`useMemo(…, [])` builds the real dependencies **once**. The phone adapter shares a file through the system share sheet; the desktop adapter (`tauri-backup-deps.ts`) opens the system **Save** dialog for an export and **Open** dialog for an import. It keeps the port's share-sheet shape, so `exportNotes` and `importNotes` are the same code on both: `writeCacheFile` only remembers what to save, and `share` is where the Save dialog opens and the file is written to the place the user chose. A closed dialog is silent, like a dismissed share sheet. Then the two handlers:

**`app/src/app/(tabs)/notes/index.tsx`**

```tsx
  const onExport = async () => {
    try {
      const outcome = await exportNotes(repository, backupDeps);
      if (!outcome.ok) showAlert('Nothing exported', describeExportFailure(outcome.reason));
    } catch {
      showAlert('Nothing exported', "The notes couldn't be exported. Please try again.");
    }
  };

  const onImport = async () => {
    const outcome = await importNotes(repository, backupDeps);
    if (outcome.ok) {
      showAlert('Import complete', formatImportSummary(outcome.summary));
    } else if (outcome.reason !== 'canceled') {
      showAlert("Couldn't import", describeImportFailure(outcome.reason));
    }
  };
```

| Behaviour | Why |
|---|---|
| A successful **export** shows nothing | The share sheet *was* the feedback |
| An export `catch` shows a generic message | `exportNotes` can still throw (disk full, share sheet error) |
| `outcome.reason !== 'canceled'` | Dismissing the picker is silent |
| Success shows the **counts** | "2 added · 1 updated · 0 unchanged · 1 skipped": the user sees exactly what happened |

And the buttons themselves, in the list header:

**`app/src/components/notes-list-view.tsx`**

```tsx
              disabled={empty}
              onPress={onExport}
              hitSlop={8}>
              <ThemedText style={[styles.action, empty && styles.actionDisabled]}>Export</ThemedText>
```

Export is **disabled when there are no notes**; Import is always available (it is the way to *get* notes).

On the **web**, the whole tab shows "Notes aren't available on the web version yet." because there is no file storage there (`Platform.OS === 'web'` at the top of `NotesTabScreen`).

---

## 7. A round trip, with two devices

```mermaid
sequenceDiagram
  participant P as Phone (iOS)
  participant F as Files / Drive
  participant T as Tablet (Android)

  P->>P: Notes tab → Export
  P->>F: my-quote-notes-2026-10-11.json (via share sheet)
  Note over F: the user's own storage
  T->>F: Notes tab → Import → pick the file
  T->>T: validate (lenient) → merge → save
  T->>T: "3 added · 0 updated · 0 unchanged · 0 skipped"
  Note over T: importing it AGAIN reports<br/>"0 added · 0 updated · 3 unchanged"
```

---

## 8. What can go wrong, and what the user sees

| Situation | Outcome | Message |
|---|---|---|
| Export with no notes | `empty` | "You don't have any notes to export yet." (the button is also disabled) |
| No share sheet on the device | `share-unavailable` | "Sharing isn't available on this device." |
| User cancels the picker | `canceled` | *(nothing)* |
| A 12 MB file | `too-large` (never read) | "That file is larger than 10 MB…" |
| Not JSON | `not-json` | "That file isn't valid JSON…" |
| JSON from some other app | `wrong-app` | "That file wasn't exported from this app." |
| From a **newer** build | `newer-version` | "…made by a newer version of the app. Update the app and try again." |
| A few bad entries | success, `skipped > 0` | "…· 2 skipped" |
| Disk write fails during import | `save-failed` | "The notes couldn't be saved, so nothing was changed." (and it is true) |
| Importing an **older** backup | success | A note you deleted can **come back** (no tombstones; documented) |

---

## 9. The tests

`notes-backup.test.ts` has 25 cases and `expo-backup-deps.test.ts` has 3. Because `BackupDeps` is injected, the flows are tested with a small `fakeDeps()` that *records* what was written and shared:

**`app/src/lib/notes/notes-backup.test.ts`**

```ts
function fakeDeps(overrides: Partial<BackupDeps> = {}) {
  const written: { name: string; content: string }[] = [];
  const shared: string[] = [];
  const deps: BackupDeps = {
    writeCacheFile: async (name, content) => {
      written.push({ name, content });
      return `file:///cache/${name}`;
    },
    isShareAvailable: async () => true,
    share: async (uri) => {
      shared.push(uri);
    },
    pickJsonFile: async () => ({ canceled: true }),
    ...overrides,
  };
  return { deps, written, shared };
}
```

`Partial<BackupDeps>` plus `...overrides` is a handy test idiom: "all defaults, but let this one test replace a single capability". The tests assert guarantees such as "refuses a file over the size limit **without reading it**" and "includes edits that have not been written to disk yet".

---

## Recap

- Export and import are the app's only "sync": a JSON file moved by the user through the OS share sheet and picker.
- `BackupDeps` is the port; Expo provides the phone adapter, Tauri's dialogs provide the desktop one; tests provide a recording fake.
- Export flushes pending edits, refuses when empty or when sharing is unavailable, writes to cache and shares.
- Import checks size, reads, parses leniently, merges through the repository, and reports counts; each failure is a *code*.
- Messages live in a `Record<ImportFailure, string>`, which the compiler forces to stay complete.
- Android's picker is made permissive because providers mislabel `.json`.

## Check yourself

<details>
<summary>1. Why does <code>exportNotes</code> call <code>repository.flush()</code> before reading the document?</summary>

Because notes are written to disk after a debounce, but the in-memory document is what gets exported. Flushing guarantees that anything typed a moment ago is both in the exported file and on disk.
</details>

<details>
<summary>2. A user imports a 20 MB file. What is read from disk?</summary>

Nothing. `picked.size` is checked against `MAX_IMPORT_BYTES` first and the import returns `too-large` before `text()` is ever called.
</details>

<details>
<summary>3. You add <code>'duplicate-backup'</code> to <code>RefusalReason</code>. What does the compiler do?</summary>

It reports an error at `IMPORT_FAILURE_MESSAGES`, because `Record<ImportFailure, string>` now lacks a key. You cannot ship a refusal without a message.
</details>

<details>
<summary>4. After deleting a note, the user imports last month's backup that contained it. What happens, and why?</summary>

The note reappears: it is added back, because there is no record that it was deleted (no tombstones) and import never removes or filters notes. The design accepts and documents this.
</details>

---

**Next:** [Chapter 16 · UI building blocks](16-ui-building-blocks.md)
