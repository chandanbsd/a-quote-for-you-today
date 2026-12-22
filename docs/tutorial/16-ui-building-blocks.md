# 16 · UI building blocks

> The palette, the type, the spacing scale and the handful of small components and hooks every screen is assembled from.

| | |
|---|---|
| **You will learn** | The Manuscript design tokens · fonts · `ThemedText` · `ContentColumn` and `SplitView` · window-width layout · safe areas and the top inset (including iPad floating windows) · buttons and accessibility · images, gradients and animation basics |
| **You should already know** | Chapters [7](07-react-for-angular-developers.md), [8](08-react-native-and-expo.md) and [10](10-app-architecture.md) |
| **Reading time** | about 40 minutes |
| **Code touched** | `app/src/constants/*`, `components/themed-text.tsx`, `content-column.tsx`, `split-view.tsx`, `back-button.tsx`, `note-button.tsx`, `history-card.tsx`, `hooks/use-is-wide.ts`, `hooks/use-top-inset.ts` |

---

## 1. Design tokens

Nothing in a component hard-codes a colour, a font name or a margin. They come from three small files.

### 1.1 Colour and type: `Manuscript`

**`app/src/constants/manuscript.ts`**

```ts
export const Manuscript = {
  backgroundSolid: '#0a1f18',
  backgroundGradient: ['#1c4636', '#0a1f18', '#040a07'],
  overlayGradient: ['rgba(4,10,7,0)', 'rgba(4,10,7,0.55)', 'rgba(4,10,7,0.94)'],
  gold: '#d4af5a',
  goldDark: '#b8923f',
  ivory: '#f1e6c8',
  sage: '#8ba98f',
  cardBackground: 'rgba(241,230,200,0.07)',
  cardBorder: 'rgba(212,175,90,0.4)',
  flourish: '❋',
} as const;

export const ManuscriptFonts = {
  regular: 'EBGaramond_400Regular',
  medium: 'EBGaramond_500Medium',
  semiBold: 'EBGaramond_600SemiBold',
} as const;
```

The palette is called the **Illuminated Manuscript** theme: a deep forest green page, ivory ink, gold rubrication.

| Token | Value | Used for |
|---|---|---|
| `backgroundSolid` | `#0a1f18` | Every screen's base colour; the navigation theme; the splash |
| `backgroundGradient` | green → near-black | Behind a quote, with or without a picture |
| `overlayGradient` | transparent → 94 % black | Darkens the bottom of a picture so text is readable |
| `ivory` | `#f1e6c8` | Primary text |
| `sage` | `#8ba98f` | Secondary text: authors, dates, status |
| `gold` | `#d4af5a` | Actions, spinners, the feather, selection |
| `cardBackground`, `cardBorder` | translucent ivory / gold | Cards and dividers |
| `flourish` | `❋` | The empty-state ornament |

> **Coming from Angular:** this is a theme object like Angular Material's palette, but it is *imported*, not injected: there is no theming service and no CSS variables. The app is not adaptive to light/dark: it is **always dark** (`"userInterfaceStyle": "dark"`).

The three fonts are **EB Garamond**, installed from `@expo-google-fonts/eb-garamond` and loaded once in the root layout (chapter [9](09-routing.md)). A font **name** is just a string: `fontFamily: ManuscriptFonts.medium`. Note that in React Native you pick a *weight* by choosing a different font name, not by `fontWeight: 500`, so each weight is its own entry.

### 1.2 Spacing and device-specific numbers

**`app/src/constants/theme.ts`**

```ts
export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
```

A **spacing scale** (a 4-point grid: `one` = 4, `three` = 16). Writing `padding: Spacing.three` instead of `16` means the whole app can be re-spaced in one place and designers' "16" stays consistent. `BottomTabInset` is how much room a scrolling list leaves at the bottom so its last row clears the tab bar.

### 1.3 Layout constants

**`app/src/constants/layout.ts`**

```ts
/** Window width, in points, at which list-and-detail screens show both panes. */
export const WIDE_BREAKPOINT = 900;

/** The widest that readable content (quote text, cards, the notepad) is allowed to get. */
export const CONTENT_COLUMN_MAX_WIDTH = 720;

/** Width of the list pane when a list and its detail sit side by side. */
export const LIST_PANE_WIDTH = 360;
```

(And `WINDOW_CONTROLS_CLEARANCE = 48`, in section 5.) These four numbers *are* the responsive design. Each is defined once and tuned in one place.

---

## 2. Text

`ThemedText` is the app's single text component. It wraps React Native's `<Text>` and picks a base colour and size from a `type`.

**`app/src/components/themed-text.tsx`**

```tsx
export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return (
    <Text
      style={[
        { color: theme[themeColor ?? 'text'] },
        type === 'default' && styles.default,
```

In practice every screen **overrides** colour and font through `style`, because the product's own tokens are `Manuscript` and `ManuscriptFonts`:

**`app/src/components/history-card.tsx`**

```tsx
  date: {
    fontFamily: ManuscriptFonts.semiBold,
    fontSize: 12,
    color: Manuscript.sage,
    textTransform: 'uppercase',
  },
```

> [!NOTE]
> The `type` variants and the light/dark `Colors` behind `useTheme` come from the Expo template (chapter [10](10-app-architecture.md), section 8). Treat `ThemedText` as "a `<Text>` that accepts `style` and spreads the rest", and use `Manuscript` for appearance.

A style array applies **in order**: base colour first, then the `type` style, then the caller's `style` last, so the caller always wins.

---

## 3. Layout that follows the window, not the device

### 3.1 The one question: how wide is the window?

**`app/src/hooks/use-is-wide.ts`**

```ts
export function useIsWide(): boolean {
  const { width } = useWindowDimensions();
  return width >= WIDE_BREAKPOINT;
}
```

`useWindowDimensions()` returns the **current window** size and re-renders the component when it changes (rotation, iPad Split View, window resize). The doc comment states the principle:

**`app/src/hooks/use-is-wide.ts`**

```ts
/**
 * True when the window is wide enough for a list and its detail side by side.
 * Based on the window's width, never on the kind of device: an iPad in Split
 * View or a small desktop window is narrow, and gets the single-pane layout.
 */
```

| Window | Width (points) | `useIsWide()` |
|---|---:|---|
| iPhone, portrait | about 390 to 440 | `false` |
| iPad in Split View or Slide Over | anything under 900 | `false` |
| iPad Pro 11-inch, portrait | 834 | `false` |
| iPad Pro 13-inch, portrait | 1032 | `true` |
| iPad Pro 11-inch, landscape | 1210 | `true` |

**This is Angular's `BreakpointObserver`**, with a single breakpoint. Note the 11" iPad in portrait is *narrow* by this rule while a 13" is *wide*: the rule is about room, not about being "a tablet".

### 3.2 `ContentColumn`: a readable line length

**`app/src/components/content-column.tsx`**

```tsx
const styles = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: CONTENT_COLUMN_MAX_WIDTH,
    alignSelf: 'center',
  },
});
```

Full width up to **720 points**, then a centred column. On a phone it changes nothing (the screen is narrower than 720); on a wide window it stops text from running 1,000 points across. Backgrounds stay *outside* the column so gradients remain full-bleed:

```text
┌───────────────────────────────────────────────┐
│ full-bleed background (gradient / picture)    │
│        ┌─────────────────────────┐            │
│        │ ContentColumn (≤ 720)   │            │
│        │ quote text, cards, ...  │            │
│        └─────────────────────────┘            │
└───────────────────────────────────────────────┘
```

A test pins that `ContentColumn` adds **no padding or margin of its own** ("so wrapping content in it never shifts a phone layout").

### 3.3 `SplitView`: one tree for one pane or two

**`app/src/components/split-view.tsx`**

```tsx
export function SplitView({ list, detail }: { list: ReactNode; detail: ReactNode | null }) {
  const sideBySide = detail !== null;

  return (
    <View style={styles.row}>
      <View testID="split-list" style={sideBySide ? styles.listPane : styles.listAlone}>
        {list}
      </View>
      {sideBySide && <View style={styles.divider} />}
      {sideBySide && (
        <View testID="split-detail" style={styles.detail}>
          {detail}
        </View>
      )}
    </View>
  );
}
```

| `detail` | Result |
|---|---|
| `null` | The list fills the width (`flex: 1`) |
| a node | List gets a fixed **360-point pane**, a 1-point divider, then the detail (`flex: 1`) |

The doc comment explains the subtle design point: the list sits **at the same place in the tree** in both cases. When a window crosses the breakpoint, React keeps the *same* list instance instead of destroying and rebuilding it, so its **scroll position and paging state survive**. (Chapter [18](18-history-and-notes-screens.md) shows the bug this fixed, and the "crossing" tests.)

> **Coming from Angular:** `SplitView` takes two *slots*, like content projection with two named `<ng-content select="...">` areas, except slots are ordinary props holding JSX.

### 3.4 `EmptyDetail`

The right pane's "nothing chosen yet" message (`Choose a quote to read it and add a note.`) is its own five-line component, because it appears for both History and Notes.

---

## 4. Buttons and accessibility

**`app/src/components/note-button.tsx`**

```tsx
export function NoteButton({ hasNote, onPress }: NoteButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Write a note"
      onPress={onPress}
      hitSlop={8}
      style={styles.circle}>
      <ExpoImage source={FEATHER} tintColor={Manuscript.gold} contentFit="contain" style={styles.icon} />
      {hasNote && <View testID="note-dot" style={styles.dot} />}
    </Pressable>
  );
}
```

| Prop | Purpose |
|---|---|
| `Pressable` | The touchable primitive (replaces `TouchableOpacity`); it also reports pressed state |
| `accessibilityRole="button"` | Screen readers announce "button" |
| `accessibilityLabel="Write a note"` | What VoiceOver/TalkBack **reads out**. An icon has no text, so without this it would be unlabeled |
| `hitSlop={8}` | Extends the touch target 8 points beyond the visible 44-point circle (Apple's minimum target is 44) |
| `tintColor` | Recolours the monochrome SVG to gold, so one asset serves any colour |
| `hasNote && <View testID="note-dot" …/>` | A small gold dot when the quote already has a note |

The **`testID`** props throughout the code are for tests (`getByTestId`); `accessibilityLabel`/`Role` serve both users of assistive technology and tests (`getByRole('button', { name: 'Back' })`). Writing accessible components makes them *easier* to test, not harder.

The same pattern in the back button:

**`app/src/components/back-button.tsx`**

```tsx
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress}
      style={[styles.button, { top: topInset + Spacing.two }]}
      hitSlop={Spacing.two}>
      <SymbolView
        tintColor={Manuscript.ivory}
        name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }}
        size={20}
      />
    </Pressable>
```

`SymbolView` (from `expo-symbols`) draws an **SF Symbol** on iOS and a Material icon elsewhere from one declaration. Its `top` is computed from `useTopInset()`, the subject of the next section.

---

## 5. Safe areas and the top inset

Phones have notches, Dynamic Islands, status bars and home indicators. The OS reports how much of the screen is covered as the **safe-area insets**.

### 5.1 The tools

| Tool | Use |
|---|---|
| `SafeAreaView` (from `react-native-safe-area-context`) | A `View` that **pads itself** by the insets, optionally only some `edges` |
| `useSafeAreaInsets()` | The raw numbers `{ top, bottom, left, right }` |
| `SafeAreaInsetsContext` | The context the hooks read; `useTopInset` reads it directly so it also works without a provider (as in tests) |

Example: the picture layout pads only the bottom and sides, so the picture itself runs *under* the status bar:

**`app/src/components/quote-backdrop.tsx`**

```tsx
      <SafeAreaView
        testID="quote-text-block"
        style={[styles.textWrap, reserveActionSpace && styles.textWrapWithAction]}
        edges={['bottom', 'left', 'right']}>
```

### 5.2 The iPad problem: controls the safe area does not know about

On iPadOS 26 an app can run in a **floating window**. The OS draws window controls (close, minimise, maximise) over the window's top-left corner, **and does not include them in the safe area**. Content placed at `inset.top` would sit *under* the controls.

```text
 ┌─────────────────────────────────────┐
 │ ● ● ●  ← window controls (drawn by  │  ← ~48 points to clear
 │         the OS, not in safe area)   │
 ├─────────────────────────────────────┤
 │  ‹  back button must start below    │
 │                                     │
```

That is what `WINDOW_CONTROLS_CLEARANCE` is for:

**`app/src/constants/layout.ts`**

```ts
export const WINDOW_CONTROLS_CLEARANCE = 48;
```

### 5.3 `useTopInset`

**`app/src/hooks/use-top-inset.ts`**

```ts
function isSmallerThanScreen(): boolean {
  if (!isIPad()) return false;

  const window = Dimensions.get('window');
  const screen = Dimensions.get('screen');
  return window.width < screen.width || window.height < screen.height;
}
```

```ts
export function useTopInset(): number {
  const { safeAreaTop, floating } = useTopInsetParts();

  return floating ? Math.max(safeAreaTop, WINDOW_CONTROLS_CLEARANCE) : safeAreaTop;
}
```

```mermaid
flowchart TD
  start["useTopInset()"] --> ipad{"on an iPad?"}
  ipad -- no --> inset["safe-area top inset<br/>(status bar, notch, island)"]
  ipad -- yes --> small{"window smaller<br/>than the screen?<br/>(floating, tiled, Split View)"}
  small -- no --> inset
  small -- yes --> max["max(safe-area top, 48)"]
```

| Piece | Explanation |
|---|---|
| `Dimensions.get('window')` vs `'screen'` | *window* is the app's area; *screen* is the whole display. A floating window is smaller |
| `isIPad()` | `Platform.OS === 'ios' && Platform.isPad`. `isPad` exists only on iOS |
| `useSyncExternalStore(subscribe, isSmallerThanScreen)` | Re-evaluates when `Dimensions` fires `change`. The snapshot is a **boolean** on purpose (the comment explains: the snapshot must compare equal when nothing changed, and the React Compiler would otherwise remember one reading of `Dimensions` for good) |
| `Math.max(safeAreaTop, 48)` | Never *less* than the OS inset, but at least enough to clear the controls |

There is a second hook for components that already sit inside a `SafeAreaView` (which pads the inset itself):

**`app/src/hooks/use-top-inset.ts`**

```ts
export function useWindowControlsExtraInset(): number {
  const { safeAreaTop, floating } = useTopInsetParts();

  return floating ? Math.max(0, WINDOW_CONTROLS_CLEARANCE - safeAreaTop) : 0;
}
```

It returns only the **extra** part, `useTopInset() − safe-area inset`, so it can be added on top of what `SafeAreaView` already paid.

### 5.4 Who uses it

| Component | Uses | For |
|---|---|---|
| `BackButton` | `useTopInset()` | `top: topInset + Spacing.two` |
| `StickyQuote` | `useTopInset()` | `paddingTop: topInset + Spacing.two` |
| `HistoryBrowser` | `useTopInset()` | The list's top padding (iPad) or its top margin (phones), and where the pull-to-refresh spinner starts (iPad only; a phone's list already starts below the status bar) |
| `QuoteWithNotes` | `useTopInset()` | Where the pull-to-refresh spinner starts (section 9) |
| `RefreshFailedNotice` | `useTopInset()` | `top: topInset + Spacing.two` |
| `RefreshButton` | `useTopInset()` | `top: topInset + Spacing.two` |
| `NotesListView` | `useWindowControlsExtraInset()` | Extra header padding inside its `SafeAreaView` |

Each of these has tests that mock a phone, a full-screen iPad and a floating iPad window (`test-utils/ipad-window.ts`).

---

## 6. Pictures, gradients and the feather

**`app/src/components/quote-backdrop.tsx`**

```tsx
      <LinearGradient colors={Manuscript.backgroundGradient} style={StyleSheet.absoluteFill} />

      <ExpoImage source={{ uri: imageUrl }} contentFit="cover" transition={400} style={StyleSheet.absoluteFill} />

      <LinearGradient
        colors={Manuscript.overlayGradient}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
```

A **stack of three layers**, drawn bottom to top, all filling the screen:

1. a dark green gradient (visible while the picture loads, and the whole background when there is none),
2. the quote's **picture**, covering the area (`contentFit="cover"`, like CSS `object-fit: cover`) and fading in over 400 ms (`transition`),
3. a **scrim** gradient from transparent to 94 % black so the text on top stays readable.

`pointerEvents="none"` lets touches pass through the scrim to whatever is beneath. `expo-image` caches downloaded pictures on disk and in memory, which is why scrolling back through History is instant.

---

## 7. Entrance animation

**`app/src/components/history-card.tsx`**

```tsx
    // Reanimated's FadeInUp/FadeInDown naming refers to the direction motion
    // originates FROM, not the direction it moves: FadeInDown starts below
    // and rises up, which is what we want here (FadeInUp would start above
    // and fall down) — see reanimated's Fade.ts source for confirmation.
    <Animated.View entering={FadeInDown.delay(entranceDelay).duration(400)}>
```

`entering` is a **declarative animation**: say what should happen when this view mounts, and Reanimated runs it on the UI thread. The delay staggers the cards:

**`app/src/components/history-browser.tsx`**

```tsx
            entranceDelay={Math.min(distanceFromBottom, MAX_STAGGER_STEPS) * STAGGER_STEP_MS}
```

With `STAGGER_STEP_MS = 60` and `MAX_STAGGER_STEPS = 8`, the newest card appears first and each older one 60 ms later, **capped at eight steps** (480 ms), so a long history does not take seconds to appear.

> **Coming from Angular:** `@angular/animations` `trigger`/`transition(':enter')` with `stagger()`. The difference is that this runs natively and needs no change-detection cycle.

---

## 8. A small lesson in layout stability

**`app/src/components/notes-list-row.tsx`**

```tsx
  row: {
    gap: Spacing.half,
    // One less than the usual padding: the border below takes that point, so
    // rows are exactly the size they were before they had a border.
    padding: Spacing.three - 1,
    marginHorizontal: Spacing.three,
    marginVertical: Spacing.one,
    borderRadius: Spacing.three,
    backgroundColor: Manuscript.cardBackground,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  rowSelected: {
    borderColor: Manuscript.cardBorder,
  },
```

When the "selected row" highlight was added, it was drawn with a border. A border **adds** to the box, so a selected row would grow by 2 points and everything below would jump. The fix: every row *always* has a 1-point border (transparent unless selected), and its padding is one point smaller to compensate. This is why a row's highlight changes only a colour, and why the same pattern appears in `HistoryCard`.

---

## 9. Refreshing: a spinner and a notice

Two small components serve every screen that can be refreshed.

**`app/src/components/app-refresh-control.tsx`**

```tsx
export function AppRefreshControl({ refreshing, onRefresh, offset, ...viewProps }: AppRefreshControlProps) {
  return (
    <RefreshControl
      {...viewProps}
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={Manuscript.gold}
      colors={[Manuscript.gold]}
      progressBackgroundColor={Manuscript.backgroundSolid}
      progressViewOffset={offset}
    />
  );
}
```

React Native's `RefreshControl` is the pull-to-refresh spinner. Given to a scroll view as its `refreshControl`, it appears when the reader pulls down from the top and calls `onRefresh` when they let go. It is a **controlled** component: the spinner turns for exactly as long as `refreshing` is true, so the caller owns that flag. The wrapper only dresses it. iOS reads `tintColor`; Android reads `colors` and sits the spinner on a `progressBackgroundColor` disc; `progressViewOffset` moves it down on both, so that it clears the status bar and the Dynamic Island. Callers pass `useTopInset()` as the `offset`.

`...viewProps` is for the web, and it was learned the hard way. React Native Web draws no spinner, but it **wraps the scroll view in whatever is given as `refreshControl`**: it clones that element with the scroll view as its `children`. The first version of this component ignored `children`, which is fine on a phone (where the native scroll view takes the control as a separate piece) and made every list that used it **disappear in a browser**. Unit tests run on the phone version of React Native and could not see it; a real browser did. The test `passes on the children and the style it is handed` pins it.

**`app/src/components/refresh-failed-notice.tsx`**

```tsx
export function RefreshFailedNotice({ onRetry }: { onRetry: () => void }) {
  // Below the status bar, and in a floating iPad window below its window controls.
  const topInset = useTopInset();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), VISIBLE_FOR_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;
```

A pill at the top of the screen, "Couldn't refresh. Try again.", which is a button (pressing it refreshes again, and it is also how a reader who cannot pull gets a second try). Three details:

- **It hides itself after six seconds.** The effect returns a function that clears the timer, so a notice removed earlier does not leave one running (`ngOnDestroy` with `clearTimeout`, chapter [7](07-react-for-angular-developers.md)). A test compares the timers left behind with those of a component that sets none.
- **The parent shows it only while the refresh status is `'failed'`.** A later failure goes through `'refreshing'` first, which unmounts the notice, so the next failure mounts a new one with a full six seconds.
- **`pointerEvents="box-none"` on the wrapper.** The wrapper spans the width to centre the pill, but only the pill takes touches, so whatever lies under the empty parts of the strip stays reachable.

---

## 10. The refresh button, for the web

A phone is pulled down; a browser and the desktop window cannot be. React Native Web draws no spinner for a `RefreshControl`, so on the web the same screens get a button. One small function answers whether to use it:

**`app/src/lib/pull-to-refresh.ts`**

```ts
export function pullToRefreshAvailable(): boolean {
  return Platform.OS !== 'web';
}
```

It is a **capability question**, in the spirit of chapter [10](10-app-architecture.md) (`notesAvailable`, `useIsWide`): the screens ask "can this be pulled?", not "is this the web?", and decide what to draw. Both report `web` for the browser and the desktop window, and neither can pull.

**`app/src/components/refresh-button.tsx`**

```tsx
export function RefreshButton({ status, onRefresh }: RefreshButtonProps) {
  const topInset = useTopInset();
  const refreshing = status === 'refreshing';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={status === 'failed' ? FAILED_LABEL : 'Refresh'}
      accessibilityState={{ busy: refreshing, disabled: refreshing }}
      disabled={refreshing}
      onPress={onRefresh}
      style={[styles.button, { top: topInset + Spacing.two }]}
      hitSlop={Spacing.two}>
```

It is the translucent circle of `BackButton` (section 4), at the top right, and it has three looks:

```mermaid
stateDiagram-v2
  [*] --> idle: shows the refresh arrow
  idle --> refreshing: pressed
  refreshing --> idle: the new quote arrives
  refreshing --> failed: network failure<br/>or non-2xx
  failed --> refreshing: pressed again
```

| Status | Looks like | Name a screen reader hears |
|---|---|---|
| `idle` | the ivory refresh arrow | "Refresh" |
| `refreshing` | a small gold spinner, and the button is disabled | "Refresh", busy |
| `failed` | a gold warning arrow | "Couldn't refresh. Try again." |

A failure lives **on the button** rather than in the pill of section 9, because the web's tab bar already takes the top centre, and an icon the same size as the button cannot overlap it, even in the narrowest window the desktop app allows (480 points).

> **Coming from Angular:** `[disabled]="refreshing"` and `[attr.aria-label]` on a `<button>`. The difference is that here the *same* `status` value picks the icon, the label and the disabled state, so they cannot drift apart.

Two things were found only by driving a real browser against the web build, and both are now pinned by tests:

- **The tab bar's empty strip swallowed the click.** The web tab bar is a transparent strip across the whole width, with the pill in its middle, and it lies over the top of every screen. A button under it could be *seen* but not pressed (a script's `element.click()` worked; a real mouse did not). The strip now has `pointerEvents="box-none"`, which means "I take no clicks myself, but my children do": the pill is pressable, and everything else falls through. Measured in Chrome, the strip is 82 points tall and the pill only 206 wide, so without the fix everything else in the top 82 points of a web screen, across the whole width, was dead.
- **The prop is called `onRefresh`, not `onPress`.** The Testing Library's `fireEvent.press` looks for an `onPress` on the element and then on **every ancestor**, so a button whose own prop is named `onPress` passes its "is pressed" test even when the `Pressable` inside is not wired to it (the mutation that removed the wiring survived until the prop was renamed).

---

## Recap

- Tokens (`Manuscript`, `ManuscriptFonts`, `Spacing`, layout constants) are the only source of colours, fonts and sizes.
- `useIsWide` (width at least 900) picks one pane or two; `ContentColumn` caps line length at 720; `SplitView` keeps the list mounted across the breakpoint.
- Safe areas protect against notches; `useTopInset` also clears an iPad's window controls, which the safe area omits.
- Interactive elements carry accessibility roles and labels, which tests use too.
- Pictures are a three-layer stack (gradient, image, scrim); entrance animation is declarative and capped.
- `AppRefreshControl` dresses React Native's pull-to-refresh in the app's colours and moves it below the status bar; `RefreshFailedNotice` is a self-hiding button saying a refresh failed. On the web, which cannot pull, `RefreshButton` does the job and shows a failure itself; `pullToRefreshAvailable()` decides which.

## Check yourself

<details>
<summary>1. A 13-inch iPad is in portrait at 1032 points wide. One-pane or two-pane layout, and why?</summary>

Two panes: `useIsWide()` is `width >= 900`, and layout is decided by window width, not by device kind.
</details>

<details>
<summary>2. Why does <code>useTopInset</code> return a number but <code>isSmallerThanScreen</code> return a boolean?</summary>

`useSyncExternalStore` needs a snapshot that compares equal when nothing changed; a boolean does. The number is computed *from* that boolean and the safe-area inset during render.
</details>

<details>
<summary>3. Why is <code>padding: Spacing.three - 1</code> next to <code>borderWidth: 1</code>?</summary>

So the always-present border (transparent when not selected) does not change the row's total size. Highlighting then repaints without shifting layout.
</details>

<details>
<summary>4. What does <code>pointerEvents="none"</code> on the overlay gradient allow?</summary>

Touches pass through the gradient to the views beneath it, so the scrim does not block taps on the quote text block or buttons.
</details>

---

**Next:** [Chapter 17 · The quote screen](17-the-quote-screen.md)
