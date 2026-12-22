# 09 · Routing with expo-router

> Files are routes. The app has five screens, two navigators, and one startup gate; this chapter shows how they fit.

| | |
|---|---|
| **You will learn** | File-based routing · layouts and route groups · dynamic segments and parameters · `Stack` vs tabs · navigating with `router` · the startup gate in the root layout · deep links · a splash-screen rough edge |
| **You should already know** | Angular Router (routes array, `router.navigate`, `ActivatedRoute`), chapters [7](07-react-for-angular-developers.md) and [8](08-react-native-and-expo.md) |
| **Reading time** | about 30 minutes |
| **Code touched** | everything under `app/src/app/`, plus `components/app-tabs.tsx` |

---

## 1. The route tree is the folder tree

In Angular you declare routes in a `Routes` array. In expo-router **the file system is the route table**.

```text
app/src/app/
├── _layout.tsx             the root: loads fonts and notes, then renders a Stack
├── (tabs)/
│   ├── _layout.tsx         renders the tab bar
│   ├── index.tsx           →  /            Today
│   ├── history/
│   │   └── index.tsx       →  /history     History
│   ├── philosopher.tsx     →  /philosopher the chatbot (iPhone and iPad)
│   └── notes/
│       └── index.tsx       →  /notes       Notes
├── quote/
│   └── [id].tsx            →  /quote/:id   one quote in full
└── note/
    └── [uuid].tsx          →  /note/:uuid  one note on its own
```

| Filename pattern | Meaning | Angular equivalent |
|---|---|---|
| `index.tsx` | The route for its folder (`history/index.tsx` is `/history`) | `{ path: '' }` |
| `name.tsx` | The route `/name` | `{ path: 'name', component: … }` |
| `[id].tsx` | A **dynamic segment**: `/quote/12` gives `id = "12"` | `{ path: 'quote/:id' }` |
| `_layout.tsx` | Not a route: the **navigator** that wraps every route in its folder | A parent route with a component and a `<router-outlet>` |
| `(tabs)/` | A **group**: organises files and lets them share a layout, **without** adding to the URL | A componentless parent route |

So `(tabs)/index.tsx` is `/` (not `/tabs`), and the URLs are `/`, `/history`, `/philosopher`, `/notes`, `/quote/12` and `/note/3f2b…`. `/philosopher` exists on every platform but has a tab only on iPhone and iPad; anywhere else it redirects to Today.

---

## 2. Two navigators, nested

```mermaid
flowchart TD
  root["Root layout<br/><b>Stack</b><br/>src/app/_layout.tsx"]
  tabs["(tabs) layout<br/><b>NativeTabs</b><br/>(tabs)/_layout.tsx"]
  q["quote/[id]<br/>QuoteDetailScreen"]
  n["note/[uuid]<br/>NoteScreen"]
  today["index<br/>TodayScreen"]
  hist["history/index<br/>HistoryScreen"]
  phil["philosopher<br/>PhilosopherScreen"]
  notes["notes/index<br/>NotesTabScreen"]

  root --> tabs
  root --> q
  root --> n
  tabs --> today
  tabs --> hist
  tabs --> phil
  tabs --> notes
```

- The **root** is a `Stack`: screens are *pushed* on top of each other like a deck of cards, with back navigation and the native slide animation.
- Its first child is the whole **tab bar** (`(tabs)`); `quote/[id]` and `note/[uuid]` are its **siblings**, so when they are pushed they cover the tabs (the screen has no tab bar and a back button of its own).
- Inside the tabs, the top-level screens (four on iPhone and iPad, three elsewhere) are switched, not stacked.

### The root layout

**`app/src/app/_layout.tsx`**

```tsx
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="quote/[id]" />
          <Stack.Screen name="note/[uuid]" />
        </Stack>
```

Each `Stack.Screen` names a child route by its file path. `headerShown: false` turns off the default navigation bar: every screen in this app draws its own chrome (a translucent back button floating over the quote).

### The tabs layout

**`app/src/app/(tabs)/_layout.tsx`**

```tsx
import AppTabs from '@/components/app-tabs';

export default function TabsLayout() {
  return <AppTabs />;
}
```

A layout is "a component that renders its children", so this one just delegates to `AppTabs`, which differs per platform (chapter [8](08-react-native-and-expo.md)):

**`app/src/components/app-tabs.tsx`**

```tsx
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="sun.max.fill" md="wb_sunny" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="history">
```

`NativeTabs` renders the **operating system's own tab bar** (a `UITabBarController` on iOS, a Material bottom bar on Android). `name="index"` links a tab to the `index` route in the same folder; `sf` and `md` are the SF Symbol and Material icon names. On the web, `app-tabs.web.tsx` is used instead, and it lists only Today and History (plus Notes inside the desktop shell).

> [!NOTE]
> `NativeTabs` is imported from `expo-router/unstable-native-tabs`. The word *unstable* is in the import path: the API may change between Expo releases. It is the one place the app leans on an unstable surface.

---

## 3. The startup gate

Everything begins in the root layout, and it does something Angular has no direct analogue for: **it refuses to render the app until two asynchronous things are ready.**

**`app/src/app/_layout.tsx`**

```tsx
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    EBGaramond_400Regular,
    EBGaramond_500Medium,
    EBGaramond_600SemiBold,
  });
  const [notesLoaded, setNotesLoaded] = useState(false);

  useFlushNotesOnClose(notesRepository);

  useEffect(() => {
    let active = true;
    notesRepository
      .load()
      .then((report) => {
        if (report.status === 'unreadable') {
          showAlert(
            "Couldn't read your saved notes",
            'A copy of the unreadable file was kept. You can import a backup from the Notes tab.'
          );
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setNotesLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!fontsAllowRender({ fontsLoaded, fontError }) || !notesLoaded) {
    return null;
  }
```

```mermaid
stateDiagram-v2
  [*] --> Waiting: app starts
  state Waiting {
    [*] --> FontsLoading
    FontsLoading --> FontsSettled: loaded, or failed
    --
    [*] --> NotesLoading
    NotesLoading --> NotesSettled: loaded, unreadable, or failed
  }
  Waiting --> Ready: both settled
  Ready --> [*]: render providers, Stack and tabs
```

| Step | Why |
|---|---|
| `useFonts({…})` | The EB Garamond font files load asynchronously. Rendering text before they arrive would flash a fallback font |
| `notesRepository.load()` | Reads `notes.json` **before any screen can ask for a note**, so a screen never sees a "not loaded yet" state (chapter [14](14-notes-repository-and-react.md)) |
| `.catch(() => undefined)` then `.finally(…)` | A notes failure must never leave the app blank. Whatever happens, `notesLoaded` becomes `true` |
| `fontsAllowRender({ fontsLoaded, fontError })` | True once the fonts loaded, **or failed**: a font *error* still lets the app proceed (system font) rather than hanging forever. Inside the desktop window it is true at once (next paragraph) |
| `useFlushNotesOnClose(notesRepository)` | Desktop only: when the user closes the window, wait for the notes' last save before it goes (next paragraph). A phone saves when the app goes to the background, but closing a desktop window never hides the page first |
| `let active = true` / cleanup sets it `false` | If the layout unmounts before `load()` resolves, do not set state on a gone component |
| `return null` | Render nothing. The native splash screen is still held up (next section), so the user sees no blank frame |

**Why the desktop window does not wait for fonts.** `useFonts` watches each font with a `FontFaceObserver` unless the browser calls itself Safari. A window made by Tauri on macOS is a bare `WKWebView`, which does not, and WebKit never settles some of the observer's promises while the font file is still being fetched. `useFonts` then stays false until its own 12 second timeout, and the first launch shows a blank window for all of it (measured: 12.2 seconds; with the gate open the first screen draws within 300 milliseconds). The fonts ship inside the app and load in milliseconds, and the browser swaps them in when they do, so `lib/fonts-allow-render.ts` lets the desktop shell draw without waiting.

**Why closing a desktop window needs its own save.** Notes autosave 600 milliseconds after the last keystroke, and `NotesPanel` also saves when the app is backgrounded. Closing a window does neither: the page is destroyed with no "hidden" event, so text typed in those last 600 milliseconds was lost (measured: 3 of 3 trials, on a real shell). `useFlushNotesOnClose` registers a close handler through `lib/notes/tauri-flush-on-close.ts`; Tauri waits for it, then closes the window. The handler never blocks the close: a failed save is ignored and a save that never finishes is abandoned after 3 seconds.

The alert for an unreadable notes file (`showAlert`, chapter [15](15-notes-backup.md)) is the only place the app surfaces a notes-storage problem at startup, and it names the recovery path (import a backup from the Notes tab).

### Providers

**`app/src/app/_layout.tsx`**

```tsx
  return (
    <NotesProvider repository={notesRepository}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="light" />
        <AnimatedSplashOverlay />
```

Three layers wrap everything: the notes repository (Context, chapter [7](07-react-for-angular-developers.md)), the navigation theme, and the splash overlay. The theme is built once at module level so the *navigation container* matches the app's colour during transitions:

**`app/src/app/_layout.tsx`**

```tsx
const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: Manuscript.backgroundSolid },
};
```

Without this, a push to `/quote/[id]` would flash the default dark theme's grey while the new screen slides in.

---

## 4. The splash screen, and a rough edge

Three things draw "the splash", and it helps to name them:

| Layer | What | Controlled by |
|---|---|---|
| **Native launch screen** | Shown by the OS from the first millisecond, before any JavaScript | `expo-splash-screen` plugin in `app.json`: dark green `#0A1F18` and the app's own icon |
| **`SplashScreen.preventAutoHideAsync()`** | Keeps the native screen up until JS says otherwise | Called at module load in `_layout.tsx` |
| **`AnimatedSplashOverlay`** | A full-screen React view that hides the native screen and then fades out | `components/animated-icon.tsx` |

**`app/src/components/animated-icon.tsx`**

```tsx
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => {
          setAnimate(true);
        });
      }}
      style={styles.splashOverlay}>
      {image}
    </View>
```

The overlay renders, and *once it has been laid out* it tells the native splash to go away, then animates itself to transparent over 600 ms. The idea (a seamless hand-off with no empty frame) is sound.

> [!WARNING]
> **Rough edge, found by reading the code, not by running it on a device.** The overlay is still the Expo template's. It draws `expo-logo.png` (a white Expo logo, 228 × 213 px) at 76 × 71 on a **`#208AEF` blue** background (excerpt below). The native splash and the app are dark green with the quote-mark icon, so on a cold start the sequence should be *dark green splash → a blue Expo-logo screen fading out → the app*.

**`app/src/components/animated-icon.tsx`**

```tsx
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#208AEF',
```

If that matches what you see on a device, replacing the overlay's image and colour with the app's own is a small, self-contained fix. (The `.web.tsx` variant renders nothing, which is why the web build is unaffected.)

---

## 5. Pages: reading parameters and navigating

### 5.1 A screen is just a default-exported component

**`app/src/app/note/[uuid].tsx`**

```tsx
/** Opened from the Notes tab: one note on its own. */
export default function NoteScreen() {
  const { uuid } = useLocalSearchParams<{ uuid?: string }>();
  const router = useRouter();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/notes'));

  return <NoteDetail uuid={uuid} onClose={goBack} />;
}
```

| Piece | Angular equivalent |
|---|---|
| `export default function …` | The component named in the route |
| `useLocalSearchParams<{ uuid?: string }>()` | `route.snapshot.paramMap.get('uuid')`. The generic is a hint about the shape; **at runtime every value is a string (or missing)** |
| `useRouter()` | Injecting `Router` |
| `router.canGoBack()` / `router.back()` | `location.back()` |
| `router.replace('/notes')` | `router.navigate(['/notes'], { replaceUrl: true })` |

Look at `goBack`. A normal visit has a history entry to return to. A **cold deep link** (the app launched straight onto this URL) does not, so `back()` would do nothing and strand the user. The fallback `replace('/notes')` guarantees an exit.

### 5.2 Navigating with parameters

**`app/src/app/(tabs)/history/index.tsx`**

```tsx
  const openQuote = useCallback(
    (item: HistoryItem) => {
      router.push({
        pathname: '/quote/[id]',
        params: {
          id: String(item.id),
          uuid: item.uuid ?? '',
          text: item.text,
          author: item.author ?? '',
          imageUrl: resolveImageUrl(item.image_url) ?? '',
          publishedOn: item.published_on,
        },
      });
    },
    [router]
  );
```

`pathname` names the route *pattern*; `params` supplies values. `id` fills the `[id]` segment, and every **other** key becomes a **query string** entry. All values must be strings, hence `String(item.id)` and the `?? ''` fallbacks for optional fields.

> [!IMPORTANT]
> **The whole quote travels in the URL.** The API has no "get quote by id" endpoint, so the History screen hands the detail screen the text, author, image URL and uuid it already holds. That is cheap and instant, but it means a quote screen cannot be reconstructed from `/quote/12` alone.

That has a visible, deliberate consequence in the detail screen:

**`app/src/app/quote/[id].tsx`**

```tsx
  // A cold deep link (e.g. myquoteforyoutoday://quote/999) has no back-stack
  // entry, so router.back() would be a no-op and strand the user here with
  // no way out. Fall back to replacing with the History tab in that case.
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/history'));

  if (!text) {
    return (
      <View style={styles.notFound}>
        <ThemedText style={styles.notFoundText}>This page has slipped from the archive.</ThemedText>
```

A deep link such as `myquoteforyoutoday://quote/999` has no `text` parameter, so the screen shows a gentle "slipped from the archive" message with a way back instead of crashing.

### 5.3 Navigating from the Notes tab

**`app/src/app/(tabs)/notes/index.tsx`**

```tsx
      onOpenNarrow={(uuid) => router.push({ pathname: '/note/[uuid]', params: { uuid } })}
```

The prop is named `onOpenNarrow` on purpose: it is only called on a *narrow* window. On a wide one the note opens beside the list without any navigation (chapter [18](18-history-and-notes-screens.md)).

---

## 6. The whole navigation graph

```mermaid
flowchart LR
  subgraph tabs["Tab bar"]
    T["Today<br/>/"]
    H["History<br/>/history"]
    N["Notes<br/>/notes"]
  end
  Q["Quote<br/>/quote/:id"]
  ND["Note<br/>/note/:uuid"]

  H -- "tap a card (narrow window)" --> Q
  Q -- "back" --> H
  N -- "tap a note (narrow window)" --> ND
  ND -- "back" --> N
  T <--> H
  H <--> N
  T <--> N
```

On a **wide** window (900 points or more) the two arrows from History to Quote and Notes to Note disappear: the detail appears in a second pane on the same screen, and no route changes. That keeps deep links and the narrow behaviour untouched (design decision D6 in the desktop-and-tablet spec).

---

## 7. Typed routes and deep links

| Feature | Setting | Effect |
|---|---|---|
| **Typed routes** | `experiments.typedRoutes: true` in `app.json` | The CLI generates types from the folder tree into `.expo/types/router.d.ts`. `router.push('/qoute/1')` becomes a compile error. The generated files are git-ignored, so a fresh clone gets them when you first run `npx expo start` |
| **Deep link scheme** | `"scheme": "myquoteforyoutoday"` | `myquoteforyoutoday://history` opens the History tab |
| **Web URLs** | `web.output: "static"` | The same routes are real URLs: `/history`, `/quote/12?…` |

> [!TIP]
> If `tsc --noEmit` fails on a fresh checkout with *"Cannot find module or type declarations for side-effect import of '@/global.css'"*, you have not run the dev server yet. `expo start` writes `expo-env.d.ts` and `.expo/types/`, which the `tsconfig.json` includes. Start it once and the error goes away.

---

## 8. Angular Router → expo-router cheat sheet

| Need | Angular | expo-router |
|---|---|---|
| Declare routes | `provideRouter(routes)` | Create files |
| Parent with `<router-outlet>` | A route with `children` | A folder with `_layout.tsx` |
| Group without URL | Componentless route | `(group)/` |
| Param | `:id` | `[id].tsx` |
| Read param | `ActivatedRoute` | `useLocalSearchParams()` |
| Navigate | `router.navigate(['/quote', id])` | `router.push({ pathname: '/quote/[id]', params: { id } })` |
| Go back | `Location.back()` | `router.back()` (check `canGoBack()`) |
| Guard / redirect | `canActivate` | Logic in the layout or screen; `<Redirect>`; `router.replace` |
| Lazy loading | `loadComponent` | Handled by the bundler per route |
| Link | `routerLink` | `<Link href="…">` |

---

## Recap

- Files are routes; `_layout.tsx` is a navigator; `(group)` folders organise without changing the URL; `[param]` is a dynamic segment.
- The root `Stack` holds the tab bar and the two detail screens; the tabs sit inside it.
- The root layout **gates** rendering on fonts and on `notesRepository.load()`, and returns `null` until then.
- Navigation data travels as string parameters; the quote detail screen needs them all because there is no by-id endpoint.
- Every back action checks `canGoBack()` and falls back to `replace`, so deep links cannot strand a user.
- The JS splash overlay still carries the Expo template's logo and blue.

## Check yourself

<details>
<summary>1. What is the URL of <code>src/app/(tabs)/history/index.tsx</code>?</summary>

`/history`. The `(tabs)` group does not appear in URLs, and `index` is the folder's default route.
</details>

<details>
<summary>2. Why does the root layout return <code>null</code> before fonts and notes are ready?</summary>

So no screen renders before the font files and the notes file are loaded; otherwise the first frame would use a fallback font and notes screens would have to handle a "not loaded" state. The native splash screen stays visible in the meantime.
</details>

<details>
<summary>3. A user taps <code>myquoteforyoutoday://quote/999</code> on a link while the app is closed. What do they see?</summary>

The app starts and opens `quote/[id]` with no `text` parameter, so `QuoteDetailScreen` shows "This page has slipped from the archive." and a "Back to history." link (which calls `replace('/history')` because there is nothing to go back to).
</details>

<details>
<summary>4. Why is every route parameter typed as an optional string?</summary>

URLs only carry strings, and a deep link can omit any of them. The screen has to treat each as possibly missing.
</details>

---

**Next:** [Chapter 10 · How the app is organised](10-app-architecture.md)
