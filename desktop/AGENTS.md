# Desktop shell (Tauri)

The root `AGENTS.md` applies. `desktop/README.md` is the guide for a reader; this file holds the rules for changing the shell.

- **The shell is a window onto the web export.** The UI lives in `app/`. New behaviour goes there behind a capability check (`isDesktopShell()`), in a file named `tauri-*` when it imports `@tauri-apps/*`; a test enforces that boundary.
- **The capability file is the security boundary.** `src-tauri/capabilities/default.json` lists what the page may do. Add one permission per need and keep file access scoped to `$APPDATA/quote-notes`. A refused call names the permission it lacked; a mistyped permission fails the build.
- **Check the CSP on a built app.** `npm run dev` serves the page from Expo's dev server, where the policy does not apply. The policy allows one API origin; to try a built app against another, use the overlay `tauri.local-api.conf.json`.
- **Every way the app can end saves the notes.** The close button and ⌘W reach the page's close handler; ⌘Q does not, which is why `src/quit.rs` replaces the menu's Quit item. Verify a new way to end (a menu item, a tray, a restart for an update) with a probe: edit, quit 50 ms later, expect the edit on disk, 3 trials of 3 (`docs/agents/verification.md`).
- **Verify in the real window.** Fonts, scrolling, dialogs and quitting each failed there while their unit tests passed.
- **The identifier is fixed.** `com.chandanbsd.my-quote-for-you-today` names the notes folder; changing it after anyone has notes makes them look lost.
- **Explain Rust the way Go is explained** (root `AGENTS.md` §1): the first time an idea appears in a PR, give the C# comparison. `desktop/README.md` and tutorial chapter 27 hold the vocabulary.
- Only macOS has been run. Call Windows and Linux "configured, not run" until they are.
- Gates: `cargo fmt --check`, `cargo clippy --locked -- -D warnings`, `cargo build --locked`, and `cargo audit` for dependencies.
