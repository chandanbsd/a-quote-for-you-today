# 18 · History and Notes screens

> Two lists, each with a detail pane that appears beside it on a wide window. How a chat-style history, a selectable list and a "same code, one pane or two" layout are built.

| | |
|---|---|
| **You will learn** | `FlatList` in depth: ordering, paging, headers, keys · pull to refresh at the top of an upside-down list · local selection state · the browser pattern (list + optional detail) · why the list must stay mounted across the breakpoint · deriving state during render · embedded vs full-screen detail |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md), [11](11-fetching-data.md), [16](16-ui-building-blocks.md) and [17](17-the-quote-screen.md) |
| **Reading time** | about 40 minutes |
| **Code touched** | `components/history-browser.tsx`, `app-refresh-control.tsx`, `refresh-failed-notice.tsx`, `history-card.tsx`, `notes-browser.tsx`, `notes-list-view.tsx`, `notes-list-row.tsx`, `note-detail.tsx`, and their route files |

---

## 1. The pattern both screens share

```mermaid
flowchart TD
  route["Route file (thin)<br/>reads hooks, owns navigation"] --> browser["Browser component<br/>HistoryBrowser or NotesBrowser<br/>(plain props)"]
  browser --> wide{"useIsWide()?"}
  wide -- "no (narrow)" --> one["SplitView: list only<br/>tap = navigate (a pushed screen)"]
  wide -- "yes (≥ 900 pt)" --> two["SplitView: list + detail<br/>tap = select, detail shows beside it"]
  two --> sel["selection is local state<br/>(useState), not a route"]
```

| | History | Notes |
|---|---|---|
| Route file | `app/(tabs)/history/index.tsx` | `app/(tabs)/notes/index.tsx` |
| Browser | `HistoryBrowser` | `NotesBrowser` |
| List body | a `FlatList` of `HistoryCard`s | `NotesListView` (header + `FlatList` of `NotesListRow`s) |
| Detail (wide) | `QuoteDetail` (chapter [17](17-the-quote-screen.md)) | `NoteDetail` with `embedded` |
| Detail (narrow) | pushes `/quote/[id]` | pushes `/note/[uuid]` |
| Selection key | quote `id` (a number) | `quoteUuid` (a string) |

The design decisions are recorded in the spec: **D5** (side-by-side at about 900 px, decided by width, never device) and **D6** (selection is local state, with no new routes, so deep links and the narrow behaviour do not change).

---

## 2. History: a chat-shaped list

### 2.1 Order: oldest at the top, newest at the bottom

The API returns **newest first** (chapter [5](05-api-http.md)). The product shows the list like a conversation: you arrive at the **bottom** (today), and scroll **up** to go back in time.

**`app/src/components/history-browser.tsx`**

```tsx
  // `useQuoteHistory` keeps items newest-first (matching the API's own
  // pagination order). The feed displays oldest-at-top, newest-at-bottom,
  // so the display order is simply the reverse of the fetched order.
  //
  // We deliberately do NOT use FlatList's `inverted` prop to achieve the
  // "opens scrolled to the bottom" effect: on this RN/iOS setup, `inverted`
  // was found (via a real on-device screenshot comparison — see git history
  // for this file) to composite every rendered cell with a uniform dark
  // tint/reduced opacity, independent of any of this screen's own styling.
  // A plain FlatList with reversed data + an explicit scroll-to-end achieves
  // the same visual result without that rendering bug.
  const displayItems = useMemo(() => [...items].reverse(), [items]);
```

Two ideas:

1. **Reverse a copy**: `[...items].reverse()`, because `reverse` mutates in place and `items` belongs to the hook's state. `useMemo` recomputes only when `items` changes.
2. **A documented dead end**: the obvious `inverted` prop was tried and rejected because of a rendering defect, found by comparing screenshots. The comment keeps the next developer from "simplifying" it back.

### 2.2 Arriving at the bottom

**`app/src/components/history-browser.tsx`**

```tsx
      onScroll={(event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const distanceFromEnd = contentSize.height - (contentOffset.y + layoutMeasurement.height);
        if (distanceFromEnd <= END_FOLLOW_DISTANCE) {
          followingEnd.current = true;
        } else if (contentOffset.y < lastOffset.current) {
          // Moving up is the reader leaving the end. Being far from the end is not:
          // a list that has just grown is far from its end with nobody scrolling,
          // and its scroll event can arrive before its size change does.
          followingEnd.current = false;
        }
        lastOffset.current = contentOffset.y;
      }}
      scrollEventThrottle={16}
      onContentSizeChange={() => {
        hasScrolledToEnd.current = true;
        if (followingEnd.current) {
          scrollListToEnd(listRef.current);
        }
      }}
```

Whenever the content changes size, jump (no animation) to the end, **as long as the reader is still at the end**. `followingEnd` and `lastOffset` are refs (values that must not trigger renders). `followingEnd` starts `true`; it turns `false` only when the reader scrolls **up** (the offset gets smaller) and `true` again when they are back within 80 points of the end. Scrolling up to older quotes lets go of the list, and scrolling back down to the newest picks it up again. This is the "open at the bottom, and stay there" half.

Two details came from running it in the desktop window. **Why not scroll to the end just once?** The cards grow after the first layout, because pictures finish loading and the cards take their real height, so a single jump stopped about 40 per cent short. **Why not decide "is the reader at the end?" from distance alone?** A list that has just grown is far from its end with nobody scrolling, and the scroll event reporting the new height arrived *before* the size-change callback, which made the list let go of the reader it was meant to follow. Only moving up counts as leaving.

`scrollListToEnd` (`lib/scroll-list-to-end.ts`) is the jump. On phones it is `FlatList.scrollToEnd`; on web, where `FlatList.scrollToEnd` works from estimated card sizes and stopped 57 points short (the newest card cut off), `scroll-list-to-end.web.ts` scrolls the element to its real `scrollHeight`. Metro picks the `.web.ts` file on web, the same suffix mechanism as `app-tabs.web.tsx`. `hasScrolledToEnd` is still set on the first size change; it is what the next section's guard reads.

### 2.3 Loading older quotes by scrolling *up*

**`app/src/components/history-browser.tsx`**

```tsx
      onStartReached={() => {
        // Before the initial scrollToEnd below runs, the list sits at
        // offset 0 (the top) by default, which would otherwise fire this
        // immediately on mount and trigger a spurious "load more" before
        // the user has scrolled anywhere.
        if (hasScrolledToEnd.current) {
          loadMore();
        }
      }}
      onStartReachedThreshold={0.4}
```

`onStartReached` fires when the user nears the **top** of the list (within 0.4 of a screen). The guard matters: on mount the list *starts* at offset 0 (the top) until the `scrollToEnd` above runs, which would trigger a spurious "load older" before the user touched anything. The ref says "we have arrived at the bottom; now an approach to the top is real".

And the progress/error row for those older pages sits at the **top**, as the list's header:

**`app/src/components/history-browser.tsx`**

```tsx
      ListHeaderComponent={
        loadMoreError ? (
          <Pressable onPress={loadMore} style={styles.retryRow}>
            <ThemedText style={styles.retryText}>Couldn&apos;t load older quotes. Tap to retry.</ThemedText>
          </Pressable>
        ) : isLoadingMore ? (
          <ActivityIndicator color={Manuscript.gold} style={styles.loadingMoreIndicator} />
        ) : null
      }
```

```mermaid
sequenceDiagram
  participant U as You
  participant L as FlatList
  participant B as HistoryBrowser
  participant H as useQuoteHistory

  Note over L: content first measured
  L->>B: onContentSizeChange
  B->>L: scrollToEnd (once), hasScrolledToEnd = true
  U->>L: scrolls up, near the top
  L->>B: onStartReached
  B->>H: loadMore()
  H-->>B: isLoadingMore = true
  B->>L: ListHeaderComponent shows a spinner
  H-->>B: items = older + current
  Note over L: older rows appear above, list grows upward
```

### 2.4 Stagger, key and `extraData`

| Prop | What it does |
|---|---|
| `keyExtractor={(item) => String(item.id)}` | A stable identity per row, so React matches rows between renders |
| `extraData={selectedId}` | "Re-render rows when the *selection* changes", even though `data` did not. The comment on the prop says it guards the highlight |
| `entranceDelay` per card | The staggered fade-in (chapter [16](16-ui-building-blocks.md), section 7) |

### 2.5 Which card is highlighted?

**`app/src/components/history-browser.tsx`**

```tsx
            // Narrow: the newest quote is marked. Wide: the open quote is.
            highlighted={isWide ? item.id === selectedId : index === displayItems.length - 1}
            entranceDelay={Math.min(distanceFromBottom, MAX_STAGGER_STEPS) * STAGGER_STEP_MS}
            onPress={() => (isWide ? setSelectedId(item.id) : onOpen(item))}
```

| Window | Highlight means | Tap does |
|---|---|---|
| Narrow | "this is the latest quote" (the bottom card) | navigates (`onOpen`) |
| Wide | "this is the one open beside the list" | selects (`setSelectedId`) |

The same visual treatment (a gold border) carries a different meaning depending on the layout, and the *card itself* has no idea; it receives a `highlighted` boolean.

### 2.6 The detail pane

**`app/src/components/history-browser.tsx`**

```tsx
  // Always a SplitView, with no detail on a narrow window: the list then stays
  // mounted (keeping its scroll position and its paging state) when the window
  // crosses the breakpoint, instead of being rebuilt inside a different parent.
  let detail = null;
  if (isWide) {
    detail =
      selected === undefined ? (
        <EmptyDetail message="Choose a quote to read it and add a note." />
      ) : (
        // `key` resets the detail's scroll position and note state when another quote is chosen.
        <QuoteDetail
          key={selected.id}
```

Three decisions in nine lines:

- `detail` is `null` on a narrow window and a node on a wide one, and **both go through `SplitView`**.
- With nothing chosen, the pane shows `EmptyDetail`.
- `key={selected.id}` makes choosing another quote **replace** the detail, so one quote's half-typed note, or its scroll position, cannot leak into the next (a test, "does not carry half-typed text into the next quote when the choice changes without a blur", pins it).

### 2.6.1 Why "always a `SplitView`"

```mermaid
flowchart LR
  subgraph bad["If narrow and wide were different trees"]
    n1["narrow: FlatList"] -. "window widens" .-> w1["wide: View > FlatList + Detail"]
    n1 -. "React sees a different parent:<br/>destroys and rebuilds the list" .-> lost["scroll position lost,<br/>paging restarts"]
  end
  subgraph good["Always SplitView (this code)"]
    n2["SplitView(list, null)"] -- "window widens" --> w2["SplitView(list, detail)"]
    w2 --> kept["the list is the same instance:<br/>position and paging kept"]
  end
```

This was a **real bug**, fixed in a dedicated change (`fix(app): keep the History list mounted when the window crosses the breakpoint`; the Notes list got the same one). A test counts how many times a card mounts across widen-then-narrow:

**`app/src/components/history-browser-crossing.test.tsx`**

```tsx
    expect(mockCardMounts).toBe(2);

    await resizeTo(1200);
    expect(mockCardMounts).toBe(2);

    await resizeTo(500);
    expect(mockCardMounts).toBe(2);
```

Two cards mounted once each (`2`), and **still `2`** after widening and narrowing again: no card was ever re-created.

### 2.7 The top edge

On a phone the list stops below the status bar (cards are clipped there instead of running under the clock or Dynamic Island), whereas on an iPad the cards scroll *under* the floating tab bar by design. `HistoryBrowser` computes both from `useTopInset()` and `isIPad()`:

**`app/src/components/history-browser.tsx`**

```tsx
  const topInset = useTopInset();
  const onIPad = isIPad();
  const listTop = onIPad ? topInset : 0;
  const viewportTop = onIPad ? 0 : topInset;
```

`listTop` pads the *content*; `viewportTop` moves the *list itself*. See chapter [16](16-ui-building-blocks.md), section 5, and the five "top inset" tests.

### 2.8 Pulling down at the top, and seeing what it brought

The list is upside down, so the top is where the **oldest** quotes are, and that is where the reader pulls. The `FlatList` takes the same control as the Today screen (chapter [16](16-ui-building-blocks.md), section 9):

**`app/src/components/history-browser.tsx`**

```tsx
      // Pulling down at the top, which is where the oldest quotes are.
      refreshControl={
        <AppRefreshControl refreshing={refreshStatus === 'refreshing'} onRefresh={refresh} offset={listTop} />
      }
```

`offset={listTop}` is the other half of section 2.7: on a phone the list itself already starts below the status bar, so the spinner needs no offset; on an iPad the list runs *under* the floating tab bar and the spinner has to start below it. (`FlatList` has `onRefresh` and `refreshing` props of its own, which build a plain control. A `refreshControl` replaces that one, to get the colours and the offset.)

The new quotes land at the **bottom**, off screen, and the reader is at the top. A refresh that appears to do nothing would be worse than none, so `HistoryBrowser` follows the end again whenever the newest quote changes:

**`app/src/components/history-browser.tsx`**

```tsx
  const newestId = items[0]?.id;
  const previousNewestId = useRef(newestId);
  useLayoutEffect(() => {
    if (previousNewestId.current !== undefined && newestId !== previousNewestId.current) {
      followingEnd.current = true;
    }
    previousNewestId.current = newestId;
  }, [newestId]);
```

```mermaid
sequenceDiagram
  participant U as Reader
  participant L as FlatList
  participant B as HistoryBrowser
  participant H as useQuoteHistory

  U->>L: pulls down at the top, lets go
  L->>B: onRefresh
  B->>H: refresh()
  H-->>B: refreshStatus "refreshing" (spinner)
  H-->>B: items = new quote + the quotes already loaded
  Note over B: the newest id changed, so followingEnd = true
  L->>B: onContentSizeChange (the list grew at the bottom)
  B->>L: scrollToEnd: the new quote is on screen
```

Nothing new here: the existing "stay at the end while the list grows" rule (section 2.2) does the scrolling. The effect only decides that the reader, who had scrolled up, wants to be at the end again. Three tests pin the rule: a newer quote scrolls to the end; the same quotes in a new array do not (a refresh that brings nothing leaves the reader where they were); older quotes arriving at the top do not.

The reader does not have to be the one who asks. When the app comes back on a new UTC day, `useQuoteHistory` refreshes by itself (chapter [11](11-fetching-data.md), section 4.7), and the rule above does the rest: the new quote scrolls into view at the end. That includes a reader who had scrolled up to older quotes before leaving: in a real Chrome, a list scrolled to its oldest quotes was at its newest after the return. The rule treats every refresh alike. If that proves unwelcome, the fix is a flag that tells an automatic refresh from a pulled one, so that only the pulled one forces the end.

> **Coming from Angular:** `useLayoutEffect` is `useEffect` that React runs earlier, right after it has updated the screen and before anything else can happen. It is used here because the list reports its new size soon after the update, and the flag has to be set before that report arrives. There is no close Angular twin; reach for `useEffect` unless you can name the race.

A failed refresh keeps the list and shows the same `RefreshFailedNotice` as Today, over the list. On the web, which cannot pull, the list gets a `RefreshButton` in its top corner instead (chapter [16](16-ui-building-blocks.md), section 10): in the two-pane layout it sits in the corner of the *list*, not of the window, and it also appears on the "history will gather here" screen, so the first quote can be fetched without a relaunch. The loading, error and empty screens have no list, so they cannot be pulled; the notice's button and the error screen's "Try again." cover them.

---

## 3. Notes: a selectable list

### 3.1 `NotesBrowser`

**`app/src/components/notes-browser.tsx`**

```tsx
export function NotesBrowser({ notes, onOpenNarrow, onExport, onImport }: NotesBrowserProps) {
  const isWide = useIsWide();
  const [selectedUuid, setSelectedUuid] = useState<string | undefined>(undefined);

  const list = (
    <NotesListView
      notes={notes}
      selectedUuid={isWide ? selectedUuid : undefined}
      onOpen={isWide ? setSelectedUuid : onOpenNarrow}
      onExport={onExport}
      onImport={onImport}
    />
  );
```

The same two ternaries as History: `isWide ? select : navigate`. Note `selectedUuid={isWide ? selectedUuid : undefined}`: on a narrow window nothing is shown as selected, even if a selection exists from before the window shrank.

**`app/src/components/notes-browser.tsx`**

```tsx
        <NoteDetail
          key={selectedUuid}
          uuid={selectedUuid}
          embedded
          onClose={() => setSelectedUuid(undefined)}
        />
```

`embedded` tells `NoteDetail` it is a *pane*: no back button, no room reserved for one. `onClose` clears the selection, so deleting the open note sends the pane back to "Choose a note to read or edit it."

### 3.2 `NotesListView`: header, list, empty state

**`app/src/components/notes-list-view.tsx`**

```tsx
    <SafeAreaView edges={['top']} style={styles.container}>
      <ContentColumn testID="notes-column" style={styles.column}>
        <View
          testID="notes-header"
          style={[styles.header, { paddingTop: Spacing.three + controlsExtra }]}>
          <ThemedText style={styles.title}>Notes</ThemedText>
```

- `SafeAreaView edges={['top']}` pads only the top (the tab bar handles the bottom).
- `controlsExtra` (from `useWindowControlsExtraInset`) adds the iPad window controls' room on top of the inset the `SafeAreaView` already pads.
- The header carries **Export** and **Import** (chapter [15](15-notes-backup.md)).
- An empty list shows "No notes yet / Your notes stay on this device. Export a backup now and then."

### 3.3 A row

**`app/src/components/notes-list-row.tsx`**

```tsx
      <ThemedText style={styles.date}>{formatUpdatedAt(note.updatedAt)}</ThemedText>
      <ThemedText style={styles.quote} numberOfLines={2}>
        {note.quote.text}
      </ThemedText>
      {note.quote.author && <ThemedText style={styles.author}>— {note.quote.author}</ThemedText>}
      <ThemedText style={styles.preview} numberOfLines={2}>
        {note.text}
      </ThemedText>
```

The row is built **entirely from the note's own snapshot** (`note.quote.text`, `note.quote.author`), which is why the Notes tab works offline and without ever calling the API. The date comes from `formatUpdatedAt` (`Intl.DateTimeFormat`, in the device's time zone).

---

## 4. `NoteDetail`: one note, in a pane or full screen

**`app/src/components/note-detail.tsx`**

```tsx
export function NoteDetail({ uuid, onClose, embedded = false }: NoteDetailProps) {
  const stored = useStoredNote(uuid);
  const { height } = useWindowDimensions();

  // Clearing the field removes the note from the store, but the editor must
  // stay so the note can be rewritten: keep showing the last note this screen
  // saw. The screen closes only when the user confirms Delete note.
  const [note, setNote] = useState(stored);
  if (stored !== undefined && stored !== note) setNote(stored);
```

This is a subtle problem and an uncommon React pattern, so slowly:

**The problem.** Typing, then deleting every character, is "whitespace-only text", which *removes the note from the store* (chapter [12](12-notes-core.md)). `useStoredNote(uuid)` then returns `undefined`. If the screen simply rendered `stored`, the editor would vanish **mid-edit**, and the user could not retype.

**The solution.** Keep a *local copy* of the last note seen (`note`). While `stored` is `undefined`, keep showing the old `note`; the screen closes only when the user confirms **Delete note** (via `onDeleted` → `onClose`).

**The pattern.** `if (stored !== undefined && stored !== note) setNote(stored);` calls a state setter **during rendering**. React allows exactly this ("derive state from props during render") **if the call is conditional**, on the *same* component, and settles after one extra pass: it re-runs the function immediately, now `stored === note`, and moves on. It is the in-render alternative to a `useEffect` that copies props to state (which would paint one stale frame first).

```mermaid
stateDiagram-v2
  [*] --> showing: opened with a stored note
  showing --> showing: stored note changes (adopt it)
  showing --> emptyEditor: user clears the text<br/>(store removes the note, stored = undefined)
  emptyEditor --> showing: user types again
  emptyEditor --> closed: user confirms "Delete note" → onClose
  showing --> closed: user confirms "Delete note" → onClose
  closed --> [*]
```

### 4.1 The render

**`app/src/components/note-detail.tsx`**

```tsx
      <ScrollView
        stickyHeaderIndices={[0]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}>
        <StickyQuote text={note.quote.text} author={note.quote.author} reserveBackButton={!embedded} />
        <NotesPanel
          quote={{
            uuid: note.quoteUuid,
            text: note.quote.text,
            author: note.quote.author,
            publishedOn: note.quote.publishedOn,
          }}
          minHeight={height * 0.6}
          onDeleted={onClose}
        />
      </ScrollView>
      {!embedded && <BackButton onPress={onClose} />}
```

| Detail | Why |
|---|---|
| The same `StickyQuote` and `NotesPanel` as the quote screen | One notepad, two places |
| `quote={{ uuid: note.quoteUuid, … }}` | Rebuilds a `QuoteRef` from the **snapshot**, so no API is needed |
| No hero, no feather | Nothing to scroll between; this screen *is* the notes area |
| `minHeight={height * 0.6}` | A readable notepad even for a one-line note |
| `reserveBackButton={!embedded}` and `{!embedded && <BackButton/>}` | A pane has neither; a full screen has both |
| `stickyHeaderIndices={[0]}` | The quote is child 0 here (the hero is absent), pinned at the top |

If the note does not exist, or on the web, `NoteDetail` shows "This note isn't here any more." with a "Back to notes." link.

### 4.2 The route

**`app/src/app/note/[uuid].tsx`**

```tsx
export default function NoteScreen() {
  const { uuid } = useLocalSearchParams<{ uuid?: string }>();
  const router = useRouter();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/notes'));

  return <NoteDetail uuid={uuid} onClose={goBack} />;
}
```

A **seven-line** screen: the route's whole job is to read the parameter, supply `onClose`, and render. All behaviour is in `NoteDetail`, which the wide layout reuses unchanged.

---

## 5. What the user experiences, by window size

| Action | Narrow (phone, iPad in Split View) | Wide (iPad ≥ 900 pt, a large window) |
|---|---|---|
| Open History | Full-width list, newest at the bottom | List (360 pt) with a prompt beside it |
| Tap a quote | The quote slides over the tabs; back returns | The quote opens beside the list; the card is outlined |
| Tap another quote | (back first) | The detail is replaced; no leftover text |
| Open Notes | Full-width list with Export/Import | List beside "Choose a note to read or edit it." |
| Tap a note | The note slides over the tabs | The note opens beside the list |
| Delete the open note | Returns to the list | The pane goes back to the prompt |
| Rotate / resize across 900 pt | The list stays where it was; the detail appears or disappears | |

---

## Recap

- History and Notes share a *browser* pattern: a thin route, a plain-props body, `useIsWide()`, and a `SplitView` that always keeps the list in the same place.
- `FlatList` details: reversed copy for chat order, one `scrollToEnd`, `onStartReached` guarded until arrival, a header row for paging state, `extraData` for selection, `key` to reset a pane.
- Selection is local state, so routes and deep links never change; narrow windows navigate instead.
- `NoteDetail` keeps a local copy of the last note to survive "clear all text", and adjusts state during render.
- The "keep the list mounted" rule is guarded by tests that count component mounts.

## Check yourself

<details>
<summary>1. Why is <code>[...items].reverse()</code> wrapped in <code>useMemo</code> and not just computed inline?</summary>

So the reversed array keeps the same identity between renders when `items` has not changed. A new array each render would defeat `FlatList`'s change detection and do needless work.
</details>

<details>
<summary>2. The window is widened while a quote is selected and then narrowed again. What happens to the list's scroll position?</summary>

It is preserved: the list is always rendered inside `SplitView` at the same place in the tree, so it is the same instance throughout (the crossing test counts mounts to prove it).
</details>

<details>
<summary>3. Why does <code>NoteDetail</code> keep its own <code>note</code> state instead of using <code>stored</code> directly?</summary>

Because clearing the text removes the note from the store, which would make `stored` `undefined` and unmount the editor mid-edit. The local copy keeps the editor open until the user confirms **Delete note**.
</details>

<details>
<summary>4. What does <code>embedded</code> change?</summary>

It removes the back button and the room reserved for it, because the detail is a pane beside a list rather than a pushed screen.
</details>

---

**Next:** [Chapter 19 · Platforms: iPad, web, Android and the desktop app](19-platforms-and-desktop.md)
