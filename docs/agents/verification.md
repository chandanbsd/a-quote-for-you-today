# Verification: gates, the real thing, the final pass

AGENTS.md §4 lists the base gates and asks you to report their results. This guide adds the gates by situation, the rule about checking the real thing, and the final pass.

## Gates by situation

Run the base gates of AGENTS.md §4 first, then the rows that apply. The repository's own scripts and config hold the exact commands; the last column is the result that counts.

| When you change | Also run | Done when |
|---|---|---|
| `docs/tutorial`, or anything a chapter quotes or counts | `python3 docs/tutorial/tools/check_tutorial.py` after `git add`; `python3 docs/tutorial/tools/tutorial_numbers.py` (`--write` fixes what it finds, tutorial-upkeep.md); `python3 -m unittest discover -s docs/tutorial/tools`; the diagram checker (pr-descriptions.md) on changed chapters | `0 problem(s)`; `0 differ`, `0 not found`, `0 problem(s)` on the numbers tool's last line; `OK`; `0 failure(s)` |
| `app/package.json` or its lock file | from a clean `node_modules`: `npm ci`; `./node_modules/.bin/tsc --noEmit`; jest; `npx expo-doctor`; `npx expo install --check`; `npx expo export --platform ios`, then `android`, then `web` | the install succeeds, `21/21 checks passed`, `Dependencies are up to date`, three `Exported:` lines |
| `api/` | `GOTOOLCHAIN=go<the version in go.mod> govulncheck ./...` (dependencies-and-security.md); `gofmt -l .` (it lists `internal/httpapi/handlers_test.go`, a known leftover) | `No vulnerabilities found` |
| `.github/workflows/` | `actionlint` | no output |
| `desktop/` behaviour: window, files, dialogs, quitting, scrolling, fonts | the real window, through a probe (below) | the trial count, for example 3 of 3 |
| `app/` UI that also runs on the web (a browser, or the desktop window's page) | the web build in a real Chrome, with real mouse events (below) | the control is what `document.elementFromPoint` finds at its centre, and the screen shows what the unit tests claim |
| YAML such as `dependabot.yml` | parse it, for example `ruby -ryaml -e 'YAML.load_file("<file>")'` | no error |

## Check the real thing

Unit tests passed while the real window failed, three times: History opened mid-list (two versions passed their tests), the window stayed blank for 12 seconds, and Command-Q lost the last edit. A test of the logic is not a test of the host.

Verify anything that depends on the host (a window's life cycle, fonts, scrolling, dialogs, quitting, a deploy, a store build) in the host. For the desktop shell that is a **probe**: a window built from the real configuration, with a script injected through `initialization_script` that measures and appends JSON lines to a file, run several times. The trial count is the evidence. When the host is out of reach (a device, EAS, the deploy runner, the iOS simulator), put the check under *Not verified* and give the owner its exact steps.

## The web build in a real browser

Jest runs the **phone** version of React Native, so it cannot see what React Native Web does differently. The pull-to-refresh work had two bugs that every unit test and the iOS simulator missed, and a real Chrome found both:

- React Native Web draws no pull to refresh, but it **wraps a scroll view in whatever is given as its `refreshControl`**, by cloning that element with the scroll view as `children`. A wrapper component that dropped `children` made the whole History list disappear in a browser.
- The web tab bar is a transparent strip across the top of every screen, and it **took every click** in that band. A script's `element.click()` worked; a real mouse did not, so a refresh button under it could be seen and not pressed.

The recipe, with nothing added to the repository: install `puppeteer-core` in a scratch folder; start `npx expo start --web --port 8083 --clear` with `EXPO_PUBLIC_API_BASE_URL` pointing at a stub API you can advance a day at a time and make fail or wait; launch `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` headless. Click with `page.click` (real mouse events), check the hit target with `document.elementFromPoint` at the control's centre, and measure with `getBoundingClientRect`. `page.evaluateOnNewDocument(() => { window.__TAURI_INTERNALS__ = {} })` makes the page believe it is in the desktop window (tabs, notes and shortcuts then behave as there). This does **not** replace the desktop window: the real one runs WKWebView, so list the window under *Not verified* with the exact steps. The built-in browser pane is no substitute while it is hidden (see `environment.md`).

## Time and window events

Code that waits for a day to change, or for a window to come back, needs a clock and a window you control. What worked for the refresh on a new UTC day:

- **Real tab switches in a headless Chrome.** With puppeteer-core, `bringToFront()` on a second tab makes the first page really hidden (`blur`, then `visibilitychange` to `hidden`), and bringing it back makes it visible (`visibilitychange`, then `focus`). That is a real event, not a dispatched one. A dispatched `blur` and `focus` is the way to send `focus` alone.
- **A fake clock in the page and a matching one in the stub.** `page.evaluateOnNewDocument` can replace `Date` with a subclass that adds an offset a script moves; the stub API takes its "now" from a call (`/now?iso=...`). Set the offset **before** the page loads. Set afterwards, the app saw a clock that had gone back a day and fetched once more, which looked like a bug in the app and was a bug in the script.
- **A real midnight.** Let the stub take its day from the real UTC clock, as the real API does, and run a page that leaves shortly before 00:00 UTC and returns shortly after. No fake is involved.
- **A desktop window: a bare `WKWebView`.** A Swift program of about 90 lines (`/usr/bin/swiftc`, `-framework Cocoa -framework WebKit`) puts a `WKWebView` in an `NSWindow`, logs the page's `visibilitychange`, `focus`, `blur`, `pageshow` and `pagehide` as JSON lines, and takes commands (minimise, restore, hide, unhide, activate, cover) from a file it polls, so it needs no Screen Recording or Accessibility permission. These are the classes a Tauri window is made of, and on macOS 27 it showed that switching to another app and back sends `blur` and `focus` but **no `visibilitychange`**, while minimising, Command-H and a fully covering window do send it. Anything built on `AppState` or `visibilitychange` on the web therefore misses the usual way back to a desktop window. It is not the Tauri window itself: list that under *Not verified*. **It opens a window on the owner's screen and takes the keyboard focus for about half a minute, so ask the owner first** (`environment.md`).

## Red means the assertion failed

A test that stops with an import error or a thread panic before it asserts has not been red. Reproduce the symptom first. When no unit test can reproduce it (the quit path), a repeatable trial that fails before and passes after is the test: record both counts.

**Prove a new test can fail.** After it passes, remove the code it guards and watch it fail (a *mutation*), one rule at a time, and put the results in the PR. In the pull-to-refresh work a test of a button's press passed with the button's wiring deleted, because Testing Library's `fireEvent.press` also finds an `onPress` on an **ancestor**, and the component's own prop was named `onPress`; renaming the prop to `onRefresh` made the mutation fail the test. Other mutations exposed a missing case (a day swapped for another quote) and a missing assertion (a notice shown while refreshing). A mutation that changes nothing observable is an equivalent mutant, not a gap: say so.

A test that says a function "leaves its input alone" needs **its own input**. In the chatbot's `quotesForTheme` a mutation that sorted the caller's list in place survived, because the test shared a fixture with earlier tests and the mutation had already sorted it by then: the test compared the list with itself. Build the list inside the test, in an order the code would change.

Two more ways a test is not red. A test that expects nothing to happen (`not.toHaveBeenCalled()`) passes against code that does nothing, so have it also assert that the thing listens (that a listener was registered). And a test whose `afterEach` deletes a stand-in (`window.addEventListener`) before the hook is unmounted fails inside the hook's clean-up, with `window.removeEventListener is not a function`: unmount first with `cleanup()`.

## Try the consumer before overriding a dependency

Before proposing an override or a major bump of a transitive package, run the package that uses it against the new version. The patched `decode-uri-component` is ESM-only; under `query-string` 7 it threw `decodeComponent is not a function`, and the app passes quote text through URL parameters.

## The final pass

Before reporting, ask each question and answer it with evidence, or list it as open:

- How can this start, end, fail, update, deploy and roll back? (Command-Q was the way the app ended that the first fix missed.)
- What will the owner do next with this, and what breaks if they do it in another order? (A Go bump before a deploy; a build from a stale branch.)
- Which fact did I take from memory that a command can confirm now: the state of `main`, the production API's response, a version?
- Which sentence in my descriptions can I not prove?

Fix what the pass finds as new commits on top (stacked-prs.md), and list what you left on purpose.
