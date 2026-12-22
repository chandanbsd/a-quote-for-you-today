# 08 · React Native and Expo

> What React Native actually is, why there is no HTML or CSS, and what Expo adds on top: the platform layer of the app.

| | |
|---|---|
| **You will learn** | How React components become native views · the core components and how they differ from HTML · styling with Flexbox and `StyleSheet` · platform-specific code · what Expo is and what `app.json` controls · how development builds and Metro work · what is in `package.json` and why |
| **You should already know** | Chapter [7](07-react-for-angular-developers.md) (React) |
| **Reading time** | about 40 minutes |
| **Code touched** | `app/app.json`, `app/package.json`, `app/src/components/split-view.tsx`, `app/src/lib/notes/index.ts`, `app/src/constants/theme.ts`, and several `.web.tsx` files |

---

## 1. How a React Native app runs

```mermaid
flowchart TD
  subgraph js["JavaScript side (a JS engine called Hermes)"]
    A["Your TypeScript, bundled<br/>into one JS file by Metro"]
    B["React: runs your components,<br/>produces an element tree"]
  end
  subgraph native["Native side (C++ and platform code)"]
    C["Shadow tree + Yoga<br/>computes Flexbox layout"]
    D["Real platform views:<br/>iOS UIView, Android ViewGroup"]
    E["Native modules:<br/>files, share sheet, fonts, camera..."]
  end
  A --> B
  B -->|"describes the screen"| C
  C -->|"mounts / updates"| D
  B <-->|"direct calls"| E
```

In words:

1. **Your TypeScript is compiled and bundled** into a single JavaScript file. (In development a server called **Metro** serves it; in a release build it is packed inside the app as Hermes bytecode.)
2. That JavaScript runs inside **Hermes**, a small JS engine built for phones. There is **no browser and no DOM**.
3. React runs your components exactly as in chapter [7](07-react-for-angular-developers.md) and produces a tree of elements, but instead of DOM nodes the elements name **native components** (`View`, `Text`, `Image`).
4. A C++ layer lays the tree out with **Yoga**, a Flexbox engine, and creates or updates **real native views**: a `<View>` becomes a `UIView` on iOS and an `android.view.ViewGroup` on Android.
5. When JavaScript needs the device (read a file, open the share sheet) it calls a **native module** directly through JSI, without serialising JSON across a bridge.

In this version of React Native (0.86), the old bridge-based design is excluded by default; the pieces above (Hermes, JSI, the Fabric renderer, TurboModules) are the "New Architecture", and the only one you will meet.

> [!IMPORTANT]
> **Native views, not a web view.** A text field here *is* the operating system's text field, with its keyboard, its autocorrect and its accessibility behaviour. That is the whole selling point, and it is why there is no CSS: there is nothing to style *with* CSS.

### Threads you should know exist

| Thread | Runs | Why you care |
|---|---|---|
| **JS thread** | Your components, hooks, `fetch` callbacks | A long loop here freezes *interaction*, not scrolling |
| **UI (main) thread** | Native views, touches, native scrolling | Heavy work here drops frames |
| **Animation worklets** | Reanimated animation code marked `'worklet'` | Lets an animation run on the UI thread, immune to JS pauses |

The splash animation in `animated-icon.tsx` shows a worklet. The callback is tagged with the `'worklet'` directive so Reanimated can run it on the UI thread, and it hops back to JS with `scheduleOnRN(setVisible, false)`:

**`app/src/components/animated-icon.tsx`**

```tsx
      entering={splashKeyframe.duration(DURATION).withCallback((finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setVisible, false);
        }
      })}
```

---

## 2. The building blocks: HTML to React Native

There is no `<div>`. Everything is built from a small set of components.

| You wanted… | HTML / Angular | React Native | Used in this repo |
|---|---|---|---|
| A box | `<div>` | `<View>` | everywhere |
| Text | `<span>`, `<p>`, `<h1>` | **`<Text>`** (text *must* be inside it) | `ThemedText` wraps it |
| An image | `<img src>` | `<Image>`, or `expo-image` | `QuoteBackdrop`, `HistoryCard` |
| A button | `<button>` | `<Pressable>` | `BackButton`, `NoteButton`, cards |
| A text box | `<input>`, `<textarea>` | `<TextInput>` | `NotesPanel` |
| A scrolling page | `overflow: auto` | `<ScrollView>` | `QuoteWithNotes`, `NoteDetail` |
| A long list | `*ngFor` + virtual scroll | **`<FlatList>`** (renders only what is visible) | `HistoryBrowser`, `NotesListView` |
| A modal alert | `alert()` | `Alert.alert(...)`, which does nothing on web, so the app calls its own `showAlert(...)` | delete confirmation, import summary |
| Where's the notch? | n/a | `SafeAreaView` / `useSafeAreaInsets` | `QuoteBackdrop`, `useTopInset` |

> [!WARNING]
> **Raw strings are not allowed outside `<Text>`.** `<View>Hello</View>` throws "Text strings must be rendered within a `<Text>` component". There are no inline text nodes.

### `FlatList`: the one list you will use

**`app/src/components/notes-list-view.tsx`**

```tsx
          <FlatList
            data={notes}
            // A guard: rows must re-render when only the selection changes. Today
            // that happens anyway because renderItem is a new closure each render;
            // this keeps it true if renderItem is ever memoized without it.
            extraData={selectedUuid}
            keyExtractor={(note) => note.quoteUuid}
            renderItem={({ item }) => (
              <NotesListRow
```

| Prop | Meaning |
|---|---|
| `data` | The array to show |
| `renderItem` | A function from one item to JSX (the `*ngFor` body) |
| `keyExtractor` | A stable string id per row (the `trackBy`) |
| `extraData` | "Re-render rows when *this* changes even if `data` did not" |

`FlatList` is **virtualised**: it keeps only the rows near the screen mounted, which is what keeps a long history list smooth.

---

## 3. Styling without CSS

### 3.1 `StyleSheet.create`

**`app/src/components/split-view.tsx`**

```tsx
const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: Manuscript.backgroundSolid,
  },
  listPane: {
    width: LIST_PANE_WIDTH,
  },
  listAlone: {
    flex: 1,
  },
```

Styles are **plain JavaScript objects**, usually created at the bottom of the file with `StyleSheet.create`. Property names are camelCase CSS (`backgroundColor`, `flexDirection`), but it is *not* CSS:

| CSS / Angular habit | React Native reality |
|---|---|
| Cascade and inheritance | **None** (apart from text styles flowing into nested `<Text>`) |
| Selectors, `:hover`, media queries | None. Style *objects* are chosen in code |
| `px`, `rem`, `%` | A unitless number is a **density-independent point**; use `'100%'` for percentages |
| Default `display: block` | **Everything is `display: flex`**, and the default direction is **`column`** |
| Shorthand `margin: 8px 16px` | Longhand only: `marginVertical: 8, marginHorizontal: 16` (and `padding`, `gap` work) |
| Files per component | The styles live in the **same file** |

### 3.2 Flexbox in 60 seconds

Every `View` is a flex container whose children stack in a column by default.

| Property | Does | Example here |
|---|---|---|
| `flexDirection: 'row'` | Lay children out horizontally | `SplitView`'s `row` |
| `flex: 1` | "Take all the remaining space" | the list or detail pane |
| `alignItems` | Align across the main axis (`'center'`) | centred empty states |
| `justifyContent` | Distribute along the main axis | `'space-between'` header |
| `gap` | Space between children | `Spacing.three` between rows |
| `position: 'absolute'` | Take the element out of the flow | the feather button |
| `StyleSheet.absoluteFill` | Shorthand for `top/left/right/bottom: 0` | gradient backgrounds |

### 3.3 Conditional styles are arrays

**`app/src/components/notes-list-row.tsx`**

```tsx
      style={[styles.row, selected && styles.rowSelected]}>
```

A `style` prop may be an **array**; later entries override earlier ones, and `false`/`undefined` entries are skipped. This is the whole `[class.selected]="selected"` mechanism.

### 3.4 Design tokens

The app keeps its numbers and colours in three small files so no component hard-codes them:

| File | Contains |
|---|---|
| `constants/manuscript.ts` | The product palette (`Manuscript.gold`, `.ivory`, `.sage`, gradients) and the three EB Garamond font names |
| `constants/theme.ts` | `Spacing` (4-point scale: `one: 4` … `six: 64`), `MaxContentWidth`, `BottomTabInset`, and the template's light/dark `Colors` |
| `constants/layout.ts` | `WIDE_BREAKPOINT = 900`, `CONTENT_COLUMN_MAX_WIDTH = 720`, `LIST_PANE_WIDTH = 360`, `WINDOW_CONTROLS_CLEARANCE = 48` |

---

## 4. Platform-specific code

The same TypeScript runs on iOS, Android and the web, and sometimes it must differ. There are three tools, from coarsest to finest.

### 4.1 File suffixes

The bundler picks `name.web.tsx` over `name.tsx` when building for the web, and `name.ios.tsx` when building for iOS. This repo has three pairs of a web override, and one that goes the other way:

| Shared / native | Web override | Why |
|---|---|---|
| `components/app-tabs.tsx` | `components/app-tabs.web.tsx` | Native tabs on devices; a custom pill-shaped tab list on the web (a Notes tab only inside the desktop shell) |
| `components/animated-icon.tsx` | `components/animated-icon.web.tsx` | The splash overlay animation does not exist on the web |
| `hooks/use-color-scheme.ts` | `hooks/use-color-scheme.web.ts` | Static web rendering has no device colour scheme at build time |
| `lib/philosopher/apple-classifier.ts` | `lib/philosopher/apple-classifier.ios.ts` | The other way round: the `.ios` file is the real one and imports a native package that only exists in an iOS build, and every other platform gets a file that says "no model". A plain `import` of the package would fail to load on the web and on Android |

**`app/src/components/animated-icon.web.tsx`**

```tsx
export function AnimatedSplashOverlay() {
  return null;
}
```

Importers write `import { AnimatedSplashOverlay } from '@/components/animated-icon'` and get the right file with no condition in the code. (Other suffixes: `.ios.tsx`, `.android.tsx`, `.native.tsx`.)

### 4.2 `Platform`

**`app/src/lib/notes/index.ts`**

```ts
// A plain browser has no file storage and the notes UI is hidden there, so the
// repository gets a store that never persists anything.
const webStore: NotesFileStore = {
  load: async () => ({ document: emptyDocument(), status: 'empty', keptAside: [] }),
  save: async () => undefined,
};

// Same JSON and same safe-write store everywhere; only the file operations differ.
function chooseStore(): NotesFileStore {
  if (isDesktopShell()) return createNotesFileStore(createTauriFileOps());
  if (Platform.OS === 'web') return webStore;
  return createNotesFileStore(createExpoFileOps());
}
```

`Platform.OS` is `'ios' | 'android' | 'web'`. `Platform.select({ ios: …, android: …, default: … })` picks a value, as `Fonts` does in `theme.ts`. `Platform.isPad` (iOS only) says whether it is an iPad, and `lib/is-ipad.ts` wraps that.

### 4.3 Ask for capability, not for a device

The app's own rule (chapter [16](16-ui-building-blocks.md)) is that **layout decisions use window width, never device type**. `Platform` is for things that truly differ by operating system, such as "there is no file system on the web". A phone in landscape and a small desktop window are the same case to the layout code.

---

## 5. Expo: what sits around React Native

Plain React Native gives you the renderer and a few core APIs. Everything else (project scaffolding, native modules for fonts, images, sharing, the navigation library, cloud builds) is **Expo**.

| Expo piece | What it is | You may know it as |
|---|---|---|
| **Expo SDK** (`expo-*` packages) | Versioned, tested native modules: `expo-image`, `expo-sharing`, `expo-file-system`, … | A curated set of NuGet packages that all work together |
| **Expo CLI** (`npx expo …`) | `start`, `run:ios`, `prebuild`, `export`, `lint` | Angular CLI |
| **Metro** | The JavaScript bundler and dev server (port 8081) | The webpack/esbuild dev server behind `ng serve` |
| **Expo Router** | File-based navigation (chapter [9](09-routing.md)) | Angular Router |
| **EAS Build / Submit** | Cloud service that builds signed `.ipa` / `.aab` files | A hosted build agent with app signing |
| **Config plugins** | Small scripts that edit the generated native projects from `app.json` | MSBuild targets that patch the project |

### Continuous Native Generation

There are **no `ios/` or `android/` folders in the repository**. Both are listed in `app/.gitignore`:

**`app/.gitignore`**

```gitignore
# generated native folders
/ios
/android
```

Instead the native Xcode and Gradle projects are *generated* from `app.json` plus the installed packages by `npx expo prebuild`, and regenerated whenever you change config. You almost never edit native code by hand. That is why `app.json` matters so much.

### The development loop

```mermaid
sequenceDiagram
  participant Dev as You (editor)
  participant Metro as Metro (port 8081)
  participant App as App on simulator / device

  Note over App: installed once as a native build
  Dev->>Metro: npx expo start
  App->>Metro: GET the JS bundle
  Metro-->>App: bundle (Hermes-ready)
  Note over App: runs your TypeScript
  Dev->>Dev: edit a .tsx file
  Metro->>App: push the changed module (Fast Refresh)
  Note over App: screen updates, state is usually kept
```

You only rebuild the **native** app when a native dependency or `app.json` changes (a new icon, a new `expo-*` module). JavaScript edits arrive in under a second.

---

## 6. `app.json`, line by line

`app.json` is the single configuration file for the Expo side of the app.

**`app/app.json`**

```json
    "name": "A Quote For You Today",
    "slug": "my-quote-for-you-today",
    "version": "0.0.1",
    "orientation": "portrait",
    "icon": "./assets/images/icon.png",
    "scheme": "myquoteforyoutoday",
    "userInterfaceStyle": "dark",
```

| Key | Effect |
|---|---|
| `name` | The **display name**: Expo writes it into the iOS app's `CFBundleDisplayName`, which is the label under the icon on iPhone and iPad and the name in Settings. Change it freely |
| `slug` | The **URL-safe id** that Expo's build service (EAS) compares with the project registered under `extra.eas.projectId`. It is not shown to anyone, so it stays `my-quote-for-you-today` even though the name does not |
| `version` | The user-visible version (build numbers are managed remotely by EAS) |
| `orientation: "portrait"` | Phones are locked to portrait. The iPad gets all orientations because `supportsTablet` is on (below) |
| `icon` | The base app icon |
| `scheme` | The **deep link** scheme: `myquoteforyoutoday://quote/12` opens the app |
| `userInterfaceStyle: "dark"` | The app is dark; the Manuscript palette is fixed |

**`app/app.json`**

```json
    "ios": {
      "supportsTablet": true,
      "icon": "./assets/app.icon",
      "bundleIdentifier": "com.chandanbsd.my-quote-for-you-today",
      "infoPlist": {
        "ITSAppUsesNonExemptEncryption": false,
        "NSLocalNetworkUsageDescription": "Only if you choose a model on your own network, such as an Ollama server: the chatbot then connects to it. Nothing else on your network is used."
      }
    },
```

| Key | Effect |
|---|---|
| `supportsTablet: true` | Builds a **universal** app: iPhone and iPad. (The iPad support work flipped this one switch after the layouts were ready) |
| `icon: ./assets/app.icon` | The layered, Liquid Glass-era icon format (a folder, not a PNG) |
| `bundleIdentifier` | The app's unique id on Apple's platforms |
| `ITSAppUsesNonExemptEncryption: false` | Answers Apple's export-compliance question once, so every upload does not stop to ask |
| `NSLocalNetworkUsageDescription` | The sentence iOS shows when the app first reaches for the local network, which it does only if the person chooses a model of their own (an Ollama server) for the chatbot. Expo's generated project already allows local networking without allowing every connection, so no other setting is needed |

**`app/app.json`**

```json
    "android": {
      "adaptiveIcon": {
        "backgroundColor": "#0E2B20",
// ...
      "predictiveBackGestureEnabled": false,
      "allowBackup": true,
      "package": "com.chandanbsd.myquoteforyoutoday"
    },
    "web": {
      "output": "static",
      "favicon": "./assets/images/favicon.png"
    },
```

- `allowBackup: true` is deliberate: the notes file lives in the app's documents area, and Android's automatic backup restores it on a new device.
- `web.output: "static"` makes `expo export --platform web` produce plain HTML/JS files (and is why `use-color-scheme.web.ts` exists).

**`app/app.json`**

```json
    "plugins": [
      "expo-router",
      [
        "expo-splash-screen",
        {
          "backgroundColor": "#0A1F18",
          "image": "./assets/images/splash-icon.png",
          "imageWidth": 140
        }
      ],
      "expo-image",
      "expo-web-browser",
      "expo-font",
      "./plugins/with-scene-lifecycle"
    ],
    "experiments": {
      "typedRoutes": true,
      "reactCompiler": true
    },
```

| Key | Effect |
|---|---|
| `plugins` | Config plugins applied during `prebuild` (the native project edits each package needs; the splash plugin generates the native launch screen; the last entry is this app's own plugin, explained in chapter [21](21-build-tooling.md)) |
| `experiments.typedRoutes` | Generates TypeScript types for every route so `router.push('/nope')` is a compile error |
| `experiments.reactCompiler` | Turns on the React Compiler (chapter [7](07-react-for-angular-developers.md)) |

---

## 7. `package.json`: what is in the box

The app has 27 runtime dependencies besides the three `@tauri-apps` ones (chapter [27](27-the-desktop-shell.md)), and 7 development ones. A useful way to read them is by *why* each is there. (This was checked by searching the source for imports and reading each package's own `peerDependencies`.)

### Imported directly by the app

| Package | Used for | Where |
|---|---|---|
| `react`, `react-native` | The framework | everywhere |
| `expo-router` | Routes, `Stack`, native tabs | `app/`, `app-tabs*.tsx` |
| `expo-image` | Fast image component with caching and transitions | `QuoteBackdrop`, `HistoryCard`, `NoteButton` |
| `expo-linear-gradient` | The background gradients | `QuoteBackdrop` |
| `expo-symbols` | SF Symbols / Material icons (the back chevron) | `BackButton` |
| `expo-font` / `@expo-google-fonts/eb-garamond` | The EB Garamond typeface | `_layout.tsx` |
| `expo-splash-screen`, `expo-status-bar` | Launch screen and status bar | `_layout.tsx` |
| `expo-sharing` | The share sheet for exporting notes | `expo-backup-deps.ts` |
| `@react-native-ai/apple` | Apple's on-device language model, called through its native module (not through the `ai` package, which would add a networked provider). Only the iOS file imports it | `apple-classifier.ios.ts` |
| `react-native-reanimated`, `react-native-worklets` | Entrance animations, splash keyframes | `HistoryCard`, `animated-icon` |
| `react-native-safe-area-context` | Notch and home-indicator insets | many |

`expo-file-system` is imported (in `expo-file-ops.ts`) but is not listed, because the `expo` package depends on it.

### Needed by other libraries, not imported by name

| Package | Why it is installed |
|---|---|
| `expo` | The SDK itself. It also brings `expo-file-system`, `expo-asset` and `expo-font` along, which is why `expo-file-system` (imported in `expo-file-ops.ts`) is not listed separately |
| `expo-constants`, `expo-linking`, `react-native-screens` | Required peer dependencies of `expo-router` |
| `react-native-gesture-handler`, `react-dom`, `react-native-web` | *Optional* peers of `expo-router`; the last two are what the web export needs |
| `expo-system-ui` | Expo's own config types say `userInterfaceStyle` (the `"dark"` setting in `app.json`) "requires `expo-system-ui` be installed in your project to work on Android" |

### Listed, but not imported by any app code

| Package | Note |
|---|---|
| `expo-device`, `expo-web-browser` | No other installed package requires them. They arrived with the Expo project template (`expo-web-browser` is also named in `app.json`'s plugins) |
| `@expo/ui`, `expo-glass-effect` | Already dependencies of `expo-router` itself (it uses them for its native tabs), so they are installed either way |

> [!NOTE]
> "Not imported" is not proof that something is unused (a plugin or another library might load it), so check before removing anything. It *is* a useful signal when you wonder why a dependency is there.

### Development dependencies

| Package | Used for |
|---|---|
| `jest`, `jest-expo`, `@types/jest` | The test runner and its React Native preset (chapter [20](20-testing-the-app.md)) |
| `@testing-library/react-native` | Rendering components in tests |
| `typescript`, `@types/react`, `@types/node` | Type checking |

### Scripts

**`app/package.json`**

```json
    "start": "expo start",
    "reset-project": "node ./scripts/reset-project.js",
    "android": "expo run:android",
    "ios": "expo run:ios",
    "web": "expo start --web",
    "lint": "expo lint",
    "test": "jest"
```

`reset-project` is a leftover from the Expo template (it moves the starter code to `/example`); do not run it.

---

## 8. Things that surprise web developers

| Surprise | Explanation |
|---|---|
| "My `console.log` shows in the terminal, not a browser" | JS runs in Hermes on the device; Metro relays logs |
| "There is no `window`, no `document`, no `localStorage`" | No DOM. Files go through `expo-file-system` |
| "`fetch` works but `localhost` does not on Android" | The Android emulator's `localhost` is the emulator itself; use `10.0.2.2` (see `app/.env.example`) |
| "Changing the env var did nothing" | `EXPO_PUBLIC_*` values are **inlined at build time**; restart Metro |
| "An animation stutters only in Debug" | Debug builds run unoptimised JS; judge in a release build |
| "The back gesture and keyboard behave natively" | They are native; you configure them with props (`keyboardDismissMode`, …) |
| "Why not Expo Go?" | Expo Go is a prebuilt app with a fixed set of native modules. A project that adds its own native code is run as **its own build**: here `expo run:ios` / `expo run:android` (see the `ios` and `android` scripts) |

---

## Recap

- React Native runs your JavaScript in **Hermes** and drives **real native views**; there is no DOM or CSS.
- Learn eight components (`View`, `Text`, `Image`, `Pressable`, `TextInput`, `ScrollView`, `FlatList`, `Alert`) and Flexbox with a default **column** direction.
- Styles are JS objects; conditional styles are arrays; there is no cascade.
- Platform differences are handled by `.web.tsx` suffixes, `Platform.OS`, and, preferably, by capability (window width).
- Expo supplies the CLI, Metro, native modules and cloud builds. Native projects are generated from `app.json`, not committed.

## Check yourself

<details>
<summary>1. Why is <code>&lt;View&gt;Hello&lt;/View&gt;</code> an error?</summary>

All text must be inside a `<Text>` component, because only `<Text>` maps to a native text view. There are no loose text nodes.
</details>

<details>
<summary>2. You change <code>app.json</code>'s <code>"icon"</code>. Is Fast Refresh enough?</summary>

No. The icon is part of the **native** project generated by `prebuild`; you must regenerate and rebuild the native app. JavaScript-only changes use Fast Refresh.
</details>

<details>
<summary>3. A <code>FlatList</code> row does not update when only the selected id changes. Which prop do you check?</summary>

`extraData`. `FlatList` skips re-rendering rows when `data` is unchanged, unless `extraData` changes.
</details>

<details>
<summary>4. Where does the web build get its tab bar from, and why?</summary>

`app-tabs.web.tsx`. The native tab component does not exist in a browser, so a custom `Tabs` UI is used, and it lists only Today and History, because notes need file storage. Inside the desktop shell, which has it, `useIsDesktopShell()` adds a Notes tab.
</details>

---

**Next:** [Chapter 09 · Routing with expo-router](09-routing.md)
