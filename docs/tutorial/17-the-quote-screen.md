# 17 · The quote screen

> One scroll view, two "pages", a sticky header, a feather that fades, and a notepad that saves as you type. The most intricate screen in the app, taken apart piece by piece.

| | |
|---|---|
| **You will learn** | How `QuoteDetail` chooses a layout · the anatomy of `QuoteWithNotes` · measuring with `onLayout` · scroll snapping and sticky headers · pull to refresh · scroll-linked animation with `Animated` · keyboard handling · how `NotesPanel` autosaves and when it flushes |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md), [14](14-notes-repository-and-react.md) and [16](16-ui-building-blocks.md) |
| **Reading time** | about 45 minutes |
| **Code touched** | `components/quote-detail.tsx`, `quote-backdrop.tsx`, `quote-with-notes.tsx`, `sticky-quote.tsx`, `note-button.tsx`, `notes-panel.tsx`, `app-refresh-control.tsx`, `refresh-failed-notice.tsx`, `hooks/use-scroll-to-notes.ts` |

---

## 1. Which screen is this?

Both the **Today** tab and a **History** quote open the same component, `QuoteDetail`. It chooses between two layouts with one question.

**`app/src/components/quote-detail.tsx`**

```tsx
export function QuoteDetail({
  text,
  author,
  imageUrl,
  uuid,
  publishedOn,
  reserveBackButton = false,
  onRefresh,
  refreshing,
}: QuoteDetailProps) {
  if (notesAvailable(uuid)) {
    return (
      <QuoteWithNotes
        quote={{ uuid, text, author, publishedOn }}
        imageUrl={imageUrl}
        reserveBackButton={reserveBackButton}
        onRefresh={onRefresh}
        refreshing={refreshing}
      />
    );
  }

  return <QuoteBackdrop text={text} author={author} imageUrl={imageUrl} />;
}
```

```mermaid
flowchart TD
  q["QuoteDetail(uuid, text, …)"] --> n{"notesAvailable(uuid)?<br/>not the web AND a lowercase uuid"}
  n -- yes --> w["QuoteWithNotes<br/>the quote + notes area"]
  n -- no --> b["QuoteBackdrop<br/>just the quote"]
  w --> b2["(contains a QuoteBackdrop as its 'hero')"]
```

So there are really two screens in one: the **quote alone** (web, or an API too old to send a `uuid`) and the **quote with its notes** (everywhere else). The simple one is also *inside* the rich one, as its first "page".

---

## 2. The quote itself: `QuoteBackdrop`

`QuoteBackdrop` draws the quote in one of two layouts, chosen by whether it has a picture:

| | Has a picture | No picture |
|---|---|---|
| Background | gradient + picture + dark scrim | gradient only |
| Text | 28 pt, **bottom-left** over the picture | 38 pt, **centred** |
| Author | 16 pt italic sage | 20 pt italic sage, centred |
| Scrolls on its own? | no | **yes**, if the quote outgrows the screen (`scrollable` prop) |

**`app/src/components/quote-backdrop.tsx`**

```tsx
export function QuoteBackdrop({
  text,
  author,
  imageUrl,
  reserveActionSpace = false,
  scrollable = true,
}: QuoteBackdropProps) {
  if (!imageUrl) {
    return <TextOnlyQuote text={text} author={author} scrollable={scrollable} />;
  }
```

Two props exist *only* to let this component live inside another:

| Prop | Why |
|---|---|
| `reserveActionSpace` | The feather button floats bottom-right, so the text block's bottom padding grows by 56 points (`ACTION_SPACE`) to keep the last line clear of it |
| `scrollable` | A text-only quote can scroll on its own. Inside `QuoteWithNotes` the **parent** scrolls, and nesting a scroll view in a scroll view is a classic mobile bug. `scrollable={false}` turns the inner one off |

---

## 3. Anatomy of `QuoteWithNotes`

```text
  ┌── viewport (the screen) ──┐
  │  ┌─────────────────────┐  │   Content of ONE vertical scroll view:
  │  │ 1. HERO             │  │   ┌───────────────────────────────┐
  │  │ QuoteBackdrop       │  │   │ 1. hero      minHeight = page │ ← scroll offset 0
  │  │ (the quote, big)    │  │   ├───────────────────────────────┤
  │  │                     │  │   │ 2. StickyQuote  (pinned)      │ ← offset = notesOffset
  │  │              🪶     │  │   ├───────────────────────────────┤
  │  └─────────────────────┘  │   │ 3. NotesPanel (status + pad)  │
  │                           │   └───────────────────────────────┘
  └───────────────────────────┘        🪶 NoteButton floats over the viewport,
                                          not inside the scrolled content
```

The user sees the quote at full size. **Scroll up** (or tap the feather) and the notes area slides in; the quote shrinks to a compact **sticky header** that stays pinned at the top while you write underneath.

### 3.1 The component's skeleton

**`app/src/components/quote-with-notes.tsx`**

```tsx
export function QuoteWithNotes({
  quote,
  imageUrl,
  reserveBackButton = false,
  onRefresh,
  refreshing = false,
}: QuoteWithNotesProps) {
  const insets = useSafeAreaInsets();
  // The quote runs under the status bar, so the spinner has to start below it.
  const topInset = useTopInset();
  const { note } = useNote(quote);
  const [pageHeight, setPageHeight] = useState(0);
  const [heroHeight, setHeroHeight] = useState(0);
  const [stickyHeight, setStickyHeight] = useState(0);
  const [buttonActive, setButtonActive] = useState(true);
  const scrollY = useRef(new Animated.Value(0)).current;

  // The hero is at least one page tall; a very long text-only quote makes it taller.
  const notesOffset = Math.max(pageHeight, heroHeight);
```

| Variable | Is | Used for |
|---|---|---|
| `pageHeight` | The height of the whole component, measured | The hero is *at least* one page tall; the notes panel fills one page minus the sticky header |
| `heroHeight` | The measured height of the hero | A long text-only quote makes the hero taller than a page |
| `stickyHeight` | The measured height of the pinned quote | So the notes panel can be sized to fill the rest |
| `buttonActive` | Whether the feather accepts taps | Off once you have scrolled to the notes |
| `scrollY` | An `Animated.Value` tracking the scroll offset | Drives the feather's fade |
| `notesOffset` | `max(pageHeight, heroHeight)` | Where the notes area begins; the second snap point |

### 3.2 Measuring: `onLayout`

React Native cannot tell you "how tall am I" while rendering. You ask for a callback **after** layout:

**`app/src/components/quote-with-notes.tsx`**

```tsx
    <View
      testID="quote-with-notes"
      style={styles.root}
      onLayout={(event: LayoutChangeEvent) => setPageHeight(event.nativeEvent.layout.height)}>
      {pageHeight > 0 && (
        <>
```

```mermaid
sequenceDiagram
  participant R as React
  participant L as Native layout
  R->>L: render root View (children not yet drawn)
  L-->>R: onLayout { height: 844 }
  R->>R: setPageHeight(844) → re-render
  R->>L: now render the scroll view, hero minHeight 844, ...
  L-->>R: onLayout for hero and sticky quote
  R->>R: setHeroHeight, setStickyHeight → fine-tune
```

Until the page has been measured (`pageHeight === 0`) **nothing is rendered inside** (a test, "renders nothing until the container has been measured", pins it). It costs one extra render but gives every child exact numbers.

> **Coming from Angular:** this is `ResizeObserver` or `@ViewChild` + `ngAfterViewInit` reading `offsetHeight`, then pushing the value into a signal.

### 3.3 The scroll view's configuration

**`app/src/components/quote-with-notes.tsx`**

```tsx
          <Animated.ScrollView
            testID="quote-scroll"
            ref={scrollRef}
            stickyHeaderIndices={[1]}
            snapToOffsets={[0, notesOffset]}
            snapToEnd={false}
            decelerationRate="fast"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
```

Every prop earns its place:

| Prop | Effect |
|---|---|
| `stickyHeaderIndices={[1]}` | The child at **index 1** (the `StickyQuote`) pins at the top once scrolled to |
| `snapToOffsets={[0, notesOffset]}` | The scroll settles **only** on "the hero" or "the top of the notes". It will not rest half-way |
| `snapToEnd={false}` | Do not add a snap at the very end, so a long note scrolls freely |
| `decelerationRate="fast"` | Snap decisively instead of drifting |
| `keyboardShouldPersistTaps="handled"` | Tapping Save or Delete while the keyboard is up works on the first tap |
| `keyboardDismissMode="on-drag"` | Dragging the page down dismisses the keyboard |
| `automaticallyAdjustKeyboardInsets` | (iOS) Scroll the focused field into view when the keyboard appears |
| `scrollEventThrottle={16}` | Report scroll events about every frame (needed for the fade) |

> **Why `Animated.ScrollView`?** It is a normal scroll view that can drive an `Animated.Value` directly from its scroll position (next section).

### 3.4 The three children

**`app/src/components/quote-with-notes.tsx`**

```tsx
            <View
              style={{ minHeight: pageHeight }}
              onLayout={(event: LayoutChangeEvent) => setHeroHeight(event.nativeEvent.layout.height)}>
              <QuoteBackdrop
                text={quote.text}
                author={quote.author}
                imageUrl={imageUrl}
                reserveActionSpace
                scrollable={false}
              />
            </View>
            <StickyQuote
              text={quote.text}
              author={quote.author}
              reserveBackButton={reserveBackButton}
              onLayout={(event: LayoutChangeEvent) => setStickyHeight(event.nativeEvent.layout.height)}
            />
            {/* Tall enough that scrolling to the notes area can pin the sticky quote at the top. */}
            <NotesPanel quote={quote} minHeight={Math.max(pageHeight - stickyHeight, 0)} />
```

- **Hero**: at least `pageHeight` tall, wrapping a `QuoteBackdrop` that does not scroll by itself.
- **`StickyQuote`**: the same quote, compact (3 lines + author). Index 1 → sticky.
- **`NotesPanel`**: at least `pageHeight - stickyHeight` tall. The comment explains why: if the panel were shorter, the scroll would run out of content *before* the sticky quote reached the top, leaving it stranded part-way down (a bug found on a real device with an earlier "40 % of the viewport" minimum).

### 3.5 Pull to refresh

The same scroll view can be pulled down from the top to ask for a fresh quote. `QuoteDetail` forwards two optional props, `onRefresh` and `refreshing`, and the scroll view turns them into a **`RefreshControl`**, React Native's pull-to-refresh:

**`app/src/components/quote-with-notes.tsx`**

```tsx
            onMomentumScrollEnd={updateButtonActive}
            refreshControl={
              onRefresh ? (
                <AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} offset={topInset} />
              ) : undefined
            }>
```

```mermaid
sequenceDiagram
  participant U as Reader
  participant S as Scroll view
  participant V as TodayView
  participant H as useTodayQuote
  participant A as API

  U->>S: pulls down from the top and lets go
  S->>V: onRefresh()
  V->>H: refresh()
  H-->>V: refreshStatus "refreshing"
  V-->>S: refreshing = true (the spinner stays)
  H->>A: GET /api/v1/quote/today
  A-->>H: the quote, or a failure
  H-->>V: a new quote and "idle", or "failed"
  Note over V: key={quote.id} gives a new day's quote a fresh screen.<br/>"failed" shows RefreshFailedNotice over the old one.
```

| Detail | Why |
|---|---|
| `refreshing` is a **controlled** prop | The spinner shows for exactly as long as the parent says so. The hook's `refreshStatus` drives it, so the quote stays on screen while the spinner turns |
| `onRefresh ? … : undefined` | Without a callback there is no pull. The quote screen opened from History passes none, because its quote does not change |
| `offset={topInset}` | The quote runs under the status bar and the Dynamic Island, so the spinner would start behind them. `AppRefreshControl` (chapter [16](16-ui-building-blocks.md), section 9) passes it on as `progressViewOffset` |
| No pull on the web | React Native Web draws no spinner, so a browser and the desktop window get a button instead (chapter [16](16-ui-building-blocks.md), section 10). It does wrap the scroll view in the control it is given, which is why `AppRefreshControl` passes `children` on (chapter [16](16-ui-building-blocks.md), section 9) |

Only `QuoteWithNotes` has the pull. The picture layout does not scroll at all and the text-only layout's own scroll view is not given a control, so a quote shown without a notes area (an API that predates `uuid`) cannot be pulled.

> **Coming from Angular:** Ionic's `<ion-refresher (ionRefresh)="…">` does the same job. The difference is who ends it: Ionic asks you to call `event.target.complete()`; here you set `refreshing` back to `false`.

---

## 4. The feather: scroll-linked animation

### 4.1 The fade

**`app/src/components/quote-with-notes.tsx`**

```tsx
  const fade = scrollY.interpolate({
    inputRange: [0, Math.max(notesOffset * 0.5, 1)],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
```

```tsx
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
              useNativeDriver: false,
            })}
```

`Animated.event` **pipes the scroll offset into `scrollY`**; `interpolate` maps `0 → 1` (fully visible) to `halfway → 0` (invisible); `'clamp'` stops it going below 0 or above 1. The feather's `opacity` is then bound to `fade`:

**`app/src/components/quote-with-notes.tsx`**

```tsx
          <Animated.View
            pointerEvents={buttonActive ? 'box-none' : 'none'}
            style={[
              styles.buttonSlot,
              { right: Spacing.three, bottom: insets.bottom + Spacing.three, opacity: fade },
            ]}>
            <NoteButton hasNote={note !== undefined} onPress={scrollToNotes} />
          </Animated.View>
```

| Detail | Why |
|---|---|
| Sits **outside** the scroll view, `position: 'absolute'` | It stays fixed bottom-right while content scrolls beneath |
| `bottom: insets.bottom + Spacing.three` | Clears the home indicator |
| `pointerEvents={buttonActive ? 'box-none' : 'none'}` | When faded out, taps must not hit an **invisible** button. `'box-none'` means "this wrapper ignores touches but its children get them" |
| `hasNote={note !== undefined}` | The gold dot: from `useNote(quote)` |

`useNativeDriver: false` keeps the interpolation on the JavaScript thread. That is fine for one small view; moving it to the native driver would keep the fade smooth even while JavaScript is busy, an optimisation this code does not take.

### 4.2 Knowing whether we ended on the notes

**`app/src/components/quote-with-notes.tsx`**

```tsx
  const updateButtonActive = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const parked = event.nativeEvent.contentOffset.y >= notesOffset / 2;
    parkedOnNotes.current = parked;
    setButtonActive(!parked);
  };
```

Called when a drag ends or momentum ends (`onScrollEndDrag`, `onMomentumScrollEnd`): "did we come to rest on the notes?". The result is stored **twice, deliberately**: in a ref (`parkedOnNotes`, read by an effect) and in state (`buttonActive`, which re-renders the button's `pointerEvents`).

### 4.3 Rotating with the notes open

**`app/src/components/quote-with-notes.tsx`**

```tsx
  // Whether the view last came to rest on the notes area. A scroll view keeps
  // its offset in points, so when rotating the device (or resizing an iPad
  // window) changes `notesOffset`, a view parked on the notes area would be
  // left short of its new start, with the tail of the hero showing above it.
  const parkedOnNotes = useRef(false);

  useEffect(() => {
    if (parkedOnNotes.current) {
      scrollRef.current?.scrollTo({ y: notesOffset, animated: false });
    }
  }, [notesOffset, scrollRef]);
```

A real-device bug, solved in eight lines: a scroll view stores its offset in *points*. Rotate the iPad and `notesOffset` changes, but the offset does not, so you would be stranded part-way through the hero. The effect re-pins the view to the notes whenever `notesOffset` changes *and* you were parked there. Four tests (`when the page height changes`) pin it, including "does not move a view that is on the hero".

### 4.4 Tapping the feather

**`app/src/hooks/use-scroll-to-notes.ts`**

```ts
  const scrollToNotes = useCallback(() => {
    scrollRef.current?.scrollTo({ y: notesOffset, animated: true });
  }, [notesOffset]);
```

A ref to the scroll view and one function: `scrollTo({ y: notesOffset, animated: true })`. The `?.` makes it a no-op if the ref is not attached yet.

---

## 5. The sticky quote

**`app/src/components/sticky-quote.tsx`**

```tsx
    <View
      testID="sticky-quote"
      onLayout={onLayout}
      style={[
        styles.container,
        {
          paddingTop: topInset + Spacing.two,
          paddingLeft: Spacing.four + (reserveBackButton ? BACK_BUTTON_SPACE : 0),
        },
      ]}>
      <ContentColumn testID="sticky-quote-column" style={styles.column}>
        <ThemedText style={styles.text} numberOfLines={3}>
          {text}
        </ThemedText>
```

| Detail | Why |
|---|---|
| `numberOfLines={3}` | A long quote is truncated with an ellipsis, so the pinned header never eats the screen |
| `paddingTop: topInset + Spacing.two` | Pinned *at the top*, so it must clear the status bar and (on iPad) the window controls (chapter [16](16-ui-building-blocks.md)) |
| `reserveBackButton` → `paddingLeft` + 56 | On the pushed detail screen a back button floats at the top-left; the text starts to its right |
| `ContentColumn` inside a full-width view | Text is centred and capped on wide windows, while the background and bottom border stay full width |
| `onLayout` passed up | So the parent can size the notes panel |

---

## 6. The notepad: `NotesPanel`

### 6.1 Two copies of the text, on purpose

**`app/src/components/notes-panel.tsx`**

```tsx
  const { note, saveState, save, remove, flush } = useNote(quote);
  const [draft, setDraft] = useState(note?.text ?? '');
  const [focused, setFocused] = useState(false);
  const hasNote = note !== undefined;

  // Pick up changes made elsewhere (an import, or the same quote open in another
  // screen) as long as the user is not in the middle of typing.
  useEffect(() => {
    if (!focused) setDraft(note?.text ?? '');
  }, [note?.text, focused]);
```

| Copy | Lives in | Purpose |
|---|---|---|
| `note?.text` | The repository (the truth) | What is saved; may change from outside |
| `draft` | Component state | What the `TextInput` shows *right now*, so typing is never delayed by storage |

The effect **adopts** an outside change (an import, or another open screen) **only while the user is not typing** (`!focused`): you never overwrite words as they are being written.

### 6.2 Typing and autosave

**`app/src/components/notes-panel.tsx`**

```tsx
  const onChangeText = (text: string) => {
    setDraft(text);
    save(text);
  };
```

`save(text)` goes to the repository, which debounces (chapter [14](14-notes-repository-and-react.md)). The panel never decides *when* to write; it only reports *what* was typed and *when it is leaving*:

| Trigger | Code | Effect |
|---|---|---|
| The field loses focus | `onBlur={() => { setFocused(false); void flush(); }}` | Save now |
| The user taps **Save** | `onSave`: `void flush(); Keyboard.dismiss();` | Save now and close the keyboard |
| The app goes to the background | `AppState.addEventListener('change', …)` in an effect | Save now |
| The panel unmounts | The effect's cleanup: `void flush();` | Save now |
| 600 ms of quiet | The repository's timer | Save (debounce) |

All four "save now" paths exist so the user can **never lose the last keystrokes** by leaving quickly (the comment says so). Tests cover each: "flushes … when the panel unmounts / when the field loses focus / when the app goes to the background".

### 6.3 The status row

**`app/src/components/notes-panel.tsx`**

```tsx
          <View style={styles.actions}>
            {focused && (
              <Pressable accessibilityRole="button" onPress={onSave} hitSlop={8}>
                <ThemedText style={styles.action}>Save</ThemedText>
              </Pressable>
            )}
            {hasNote && (
              <Pressable accessibilityRole="button" onPress={confirmDelete} hitSlop={8}>
                <ThemedText style={[styles.action, styles.destructive]}>Delete note</ThemedText>
              </Pressable>
            )}
          </View>
```

| Control | Shown when | Behaviour |
|---|---|---|
| Status text | always | "Saving…" / "Saved ✓" / "Couldn't save · Retry" (tappable only on error) |
| **Save** | the field is focused | Explicit save; **never required**, because autosave is on |
| **Delete note** | a note exists | Asks first: `showAlert('Delete this note?', "This can't be undone.", …)` |

The "Save is never required" design (D6) comes from a product principle in the spec: *a forgotten tap must not lose written words*. The button exists for reassurance and to dismiss the keyboard.

### 6.4 The `TextInput`

**`app/src/components/notes-panel.tsx`**

```tsx
          multiline
          scrollEnabled={false}
          textAlignVertical="top"
          value={draft}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
```

| Prop | Why |
|---|---|
| `multiline` | A notepad, not a single line |
| `scrollEnabled={false}` | The field **grows with its text** and the page scrolls, instead of nesting a scroll view inside the page's scroll view |
| `textAlignVertical="top"` | Android centres multiline text vertically by default |
| `value` + `onChangeText` | A controlled input (chapter [7](07-react-for-angular-developers.md)) |
| `selectionColor={Manuscript.gold}` | Caret and selection match the theme |

---

## 7. A tap, a scroll and a keystroke

```mermaid
sequenceDiagram
  autonumber
  actor U as You
  participant NB as NoteButton
  participant SV as Animated.ScrollView
  participant NP as NotesPanel
  participant R as NotesRepository

  U->>NB: tap the feather
  NB->>SV: scrollTo({ y: notesOffset, animated: true })
  Note over SV: snaps to the notes, and the sticky quote pins at the top
  SV-->>NB: scrollY changes, opacity fades to 0
  SV->>SV: onMomentumScrollEnd → buttonActive = false
  U->>NP: taps the notepad
  NP->>NP: onFocus: focused = true ("Save" appears)
  U->>NP: types
  NP->>R: save(text) on each change
  R-->>NP: status "Saving…"
  U->>NP: taps Save
  NP->>R: flush()
  R-->>NP: status "Saved ✓"
  NP->>NP: Keyboard.dismiss()
```

---

## 8. What tests protect here

| File | Count | Highlights |
|---|---:|---|
| `quote-with-notes.test.tsx` | 14 | not rendered until measured; sticky header repeats the quote; notes area fills the viewport below it; the dot; **keeps the view on the notes when the page grows or shrinks**; does *not* move a view parked on the hero; the pull-to-refresh control (none without a callback, the callback, the spinner, the offset below the status bar) |
| `notes-panel.test.tsx` | 11 | Saving… then Saved ✓; Save only while focused; confirm before delete; flush on unmount, blur and background; retryable error |
| `sticky-quote.test.tsx` | 7 | three-line limit; author omitted; back-button room; below the safe area and below the window controls |
| `quote-detail.test.tsx` | 7 | notes only when the uuid is valid (`undefined`, `null`, `''`, `'not-a-uuid'` all fall back); pull to refresh passed on, and absent by default |
| `note-button.test.tsx` | 3 | labelled; draws the feather; dot only with a note |

The React Native Testing Library has no native layout engine under it, so a test cannot *measure* anything. It **fires the `layout` event by hand** to play the part of the device:

**`app/src/components/quote-with-notes.test.tsx`**

```tsx
async function renderMeasured(repository: Parameters<typeof renderWithNotes>[1]) {
  await renderWithNotes(<QuoteWithNotes quote={QUOTE} imageUrl={null} />, repository);
  await fireEvent(screen.getByTestId('quote-with-notes'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
  });
}
```

---

## Recap

- `QuoteDetail` shows the quote alone, or the quote with notes when a valid `uuid` and file storage exist.
- `QuoteWithNotes` is one scroll view: hero (≥ one page), a sticky quote (index 1), and a notes panel; it snaps between offset 0 and `notesOffset`.
- Heights are **measured** with `onLayout` and nothing renders until the page height is known.
- The feather's fade is `Animated.event` + `interpolate`; `parkedOnNotes` re-pins the view after a resize or rotation.
- `NotesPanel` keeps a local `draft` for instant typing and reports to the repository; four "leave" triggers flush immediately.
- `QuoteWithNotes` is pulled to refresh through a `refreshControl` that exists only when it is given `onRefresh`; `refreshing` is controlled by the parent, and the spinner starts below the status bar.

## Check yourself

<details>
<summary>1. Why is the <code>NotesPanel</code>'s minimum height <code>pageHeight - stickyHeight</code>?</summary>

So that scrolling to the notes can bring the sticky quote all the way to the top. A shorter panel would leave the scroll view without enough content to scroll that far.
</details>

<details>
<summary>2. The user is typing and an import changes the same note in the background. Does the field change under their fingers?</summary>

No. The effect that adopts outside changes only runs while `focused` is false, so it waits until they stop typing.
</details>

<details>
<summary>3. Why is <code>scrollable={false}</code> passed to the hero's <code>QuoteBackdrop</code>?</summary>

The outer scroll view already scrolls. A second, nested scroll view would fight it for gestures.
</details>

<details>
<summary>4. What stops a faded-out feather from receiving taps?</summary>

`pointerEvents` is set to `'none'` when `buttonActive` is false (once the view has come to rest on the notes).
</details>

<details>
<summary>5. Why does <code>TodayView</code> give <code>QuoteDetail</code> <code>key={quote.id}</code>?</summary>

So that a new day's quote is a new screen: it opens at the top with its own, empty note, instead of keeping the scroll position and the half-typed draft of yesterday's. The same quote coming back from a refresh has the same id, so nothing is rebuilt.
</details>

---

**Next:** [Chapter 18 · History and Notes screens](18-history-and-notes-screens.md)
