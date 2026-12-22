# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

## Working in this app

- **Expo packages are one set.** Change them with `npx expo install` (`--fix` aligns them), then run `npx expo-doctor`. A single package bumped by hand, or by a bot, to another SDK breaks the install. Prove an install with `npm ci` from an empty `node_modules` (`docs/agents/dependencies-and-security.md`).
- **The app also runs in a desktop window**, where `Platform.OS` is `'web'`. Ask a capability question (`isDesktopShell()`, `notesSupportedHere()`) instead of testing the platform, and lay out by window width, never by device.
- **React Native Web differs from native.** `Alert.alert` does nothing (use `showAlert`), `FlatList.scrollToEnd` stops short (use `scrollListToEnd`), and `snapToOffsets` does not snap.
- **A test cannot live under `src/app/`.** Expo Router makes a route of every script file there (`.ts`, `.tsx`, `.js`, `.jsx`; it skips only the `+api`, `+html`, `+middleware` and `+native-intent` names, see `_ctx-shared.js` and `_ctx.ios.js` in `node_modules/expo-router`), so a test file would be picked up as a screen. Keep logic in `hooks/` or `lib/`, and keep the route thin. A line of wiring in a route has no unit test, so put behaviour that must not be lost where a test can reach it: the refresh on a new UTC day is called from inside the data hooks for this reason. Otherwise check the wiring in the running app.
