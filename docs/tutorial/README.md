# Tutorial for a new developer

> **A Quote For You Today**: a guided tour of the whole codebase, written for someone who knows **Angular and C#** and has never touched **React Native, Electron or Go**. Every idea is taught with the repository's own code, with the theory beside it.

<p>
<strong>29 chapters</strong> · about <strong>67,000 words</strong> · <strong>300+ verified code excerpts</strong> · <strong>66 diagrams</strong> · exercises with tested solutions
</p>

---

## Who this is for

You are a developer who is comfortable with:

- **Angular**: components, services, dependency injection, RxJS, the router, `ng` commands.
- **C#**: classes and interfaces, async/await, LINQ, ASP.NET Core, EF Core, xUnit.
- **TypeScript**, because Angular is TypeScript.

and who is new to:

- **Go**: the language of the backend API.
- **React and React Native**: the model the mobile app is built on, and how it differs from Angular.
- **Expo**: the tooling around React Native.
- **Electron, Tauri and desktop shells**: where they fit, and the Tauri shell that is built here.

After the tutorial you will be able to read any file in this repository, explain how a request travels from a database row to a phone screen, and make a small, tested change to either side.

---

## The product in 60 seconds

**A Quote For You Today** shows one quote a day. A **Go API** with a **SQLite** file serves quotes read-only; a **React Native app** (built with Expo, for iPhone, iPad, Android and the web, and in a desktop window by a small Tauri shell) shows today's quote, a scrolling history and the user's **private notes**, which never leave the device unless the user exports them. No accounts, no analytics.

```mermaid
flowchart LR
  app["App<br/>React Native + Expo<br/>TypeScript"] -->|"HTTPS + JSON"| caddy["Caddy<br/>TLS, rate limit"]
  caddy --> api["API<br/>Go"]
  api --> db[("SQLite file")]
  app <--> notes[("notes.json<br/>on the device")]
```

---

## How to use this tutorial

Pick the path that matches why you are here.

| If you want to… | Read | Time |
|---|---|---|
| **Understand everything** | Start at the top and read in order. Each chapter builds on the last | a few evenings |
| **Work on the API first** | [0](00-big-picture.md), [1](01-rosetta-stone.md), then **[2](02-go-for-csharp-developers.md) to [6](06-api-tests.md)** | about 3¾ hours |
| **Work on the app first** | [0](00-big-picture.md), [1](01-rosetta-stone.md), then **[7](07-react-for-angular-developers.md) to [11](11-fetching-data.md)**, then [16](16-ui-building-blocks.md) to [18](18-history-and-notes-screens.md), and [20](20-testing-the-app.md) | about 7 hours |
| **Work on notes** | [7](07-react-for-angular-developers.md), [12](12-notes-core.md) to [15](15-notes-backup.md), [17](17-the-quote-screen.md), [20](20-testing-the-app.md) | about 5 hours |
| **Work on the desktop app** | [8](08-react-native-and-expo.md), [13](13-notes-storage.md), [15](15-notes-backup.md), [19](19-platforms-and-desktop.md), then **[27](27-the-desktop-shell.md)** | about 3¼ hours |
| **Work on the chatbot** | [7](07-react-for-angular-developers.md), [11](11-fetching-data.md), [20](20-testing-the-app.md), then **[28](28-the-weeping-philosopher.md)** | about 2 hours |
| **Understand builds and CI** | [0](00-big-picture.md), [21](21-build-tooling.md), [22](22-continuous-integration.md) | about 1½ hours |
| **Change something today** | [23](23-working-in-this-repo.md) (setup and rules), then the chapter for that area, then [24](24-exercises.md) | an hour to start |
| **Look something up** | [25](25-file-map.md) (file map) and [26](26-glossary.md) (glossary) | minutes |

> [!TIP]
> Keep [chapter 1, the Rosetta stone](01-rosetta-stone.md) open in a tab. It maps every Angular and C# concept you know onto its counterpart here, and it is the page you will return to most.

---

## The chapters

### Start here

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 00 | [The big picture](00-big-picture.md) | What this product is, which pieces it is made of, and how one quote travels from a row in a database to a screen in your hand. | 25 min |
| 01 | [The Rosetta stone](01-rosetta-stone.md) | Everything you already know, mapped onto what this repository uses. Keep this page open while you read the others. | 30 min |

### Part 1 · The API in Go

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 02 | [Go for C# developers](02-go-for-csharp-developers.md) | Enough Go to read every line of the API, taught through the API's own code and compared with C# at each step. | 45 min |
| 03 | [The API's architecture](03-api-architecture.md) | Four small packages, one direction of dependency, and a `main` function that wires them together by hand. | 25 min |
| 04 | [The database](04-api-database.md) | One SQLite file, four migrations, four queries, and the reasoning behind each choice. | 40 min |
| 05 | [The HTTP layer](05-api-http.md) | Routes, handlers, JSON shapes and one piece of middleware: everything between a socket and the store, with real requests and responses. | 30 min |
| 06 | [Testing the API](06-api-tests.md) | 70 tests, no mocking library, and a seam (an interface) that makes the HTTP layer and the SQL layer testable on their own. | 30 min |

### Part 2 · The app in React Native

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 07 | [React for Angular developers](07-react-for-angular-developers.md) | The React model, taught with this app's own components, and aimed squarely at the habits Angular gave you. | 50 min |
| 08 | [React Native and Expo](08-react-native-and-expo.md) | What React Native actually is, why there is no HTML or CSS, and what Expo adds on top: the platform layer of the app. | 40 min |
| 09 | [Routing with expo-router](09-routing.md) | Files are routes. The app has five screens, two navigators, and one startup gate; this chapter shows how they fit. | 30 min |
| 10 | [How the app is organised](10-app-architecture.md) | Six folders, one direction of dependency, and a handful of patterns that repeat. Learn them once and the 100 source files stop being a maze. | 30 min |
| 11 | [Fetching data](11-fetching-data.md) | One `fetch` wrapper, two hooks, and the small state machines that turn "a request in flight" into screens you can draw. | 35 min |

### Part 3 · The notes feature, end to end

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 12 | [The notes core](12-notes-core.md) | The rules of notes, written as plain functions with no React, no disk and no clock: validate, merge, create, remove, sort. | 45 min |
| 13 | [Notes storage that survives a crash](13-notes-storage.md) | A four-method interface, a three-file write protocol, and a loader that can recover from a power cut in the middle of a save. | 40 min |
| 14 | [The notes repository and how React sees it](14-notes-repository-and-react.md) | The one object that holds the notes in memory, saves them with a debounce, tells everyone when something changed, and the React hook that listens. | 45 min |
| 15 | [Backing up notes: export and import](15-notes-backup.md) | "Sync" in this app means a file you carry yourself. This chapter follows an export to the share sheet and an import back through validation, merge and a plain-language result. | 30 min |

### Part 4 · Screens and platforms

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 16 | [UI building blocks](16-ui-building-blocks.md) | The palette, the type, the spacing scale and the handful of small components and hooks every screen is assembled from. | 40 min |
| 17 | [The quote screen](17-the-quote-screen.md) | One scroll view, two "pages", a sticky header, a feather that fades, and a notepad that saves as you type. The most intricate screen in the app, taken apart piece by piece. | 45 min |
| 18 | [History and Notes screens](18-history-and-notes-screens.md) | Two lists, each with a detail pane that appears beside it on a wide window. How a chat-style history, a selectable list and a "same code, one pane or two" layout are built. | 40 min |
| 19 | [Platforms: iPad, web, Android and the desktop app](19-platforms-and-desktop.md) | What each platform gets today, how one code base serves them, and what the desktop app is and is not yet, with an Electron versus Tauri primer for someone who has never used either. | 35 min |
| 27 | [The desktop shell](27-the-desktop-shell.md) | A short Rust program, two configuration files and a few small adapters put the app in a native window. Read file by file for someone who has never seen Tauri or Rust: the permission policy, the security policy, and four bugs that only the real window showed. | 50 min |
| 28 | [The Weeping Philosopher](28-the-weeping-philosopher.md) | A chatbot that picks a theme with a language model, or without one, and never writes a quote. The seam with a fallback, Apple's model and a model of your own, search that ranks quotes, and what was run and what was not. | 45 min |

### Part 5 · Quality, tooling and delivery

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 20 | [Testing the app](20-testing-the-app.md) | 889 tests in 74 files that run in about 22 seconds with no simulator: how Jest, React Native Testing Library and a few well-chosen helpers make UI code testable. | 40 min |
| 21 | [Build tooling](21-build-tooling.md) | What turns source into something that runs: the JavaScript pipeline (Babel, Metro, TypeScript, Expo, EAS) and the Go pipeline (the compiler, a multi-stage container). Everything between `git clone` and a running binary. | 40 min |
| 22 | [Continuous integration](22-continuous-integration.md) | What GitHub checks on a push and a pull request: the API, the app and a security scan, and why every job runs on a machine that is thrown away. | 15 min |
| 23 | [Working in this repository](23-working-in-this-repo.md) | Get it running on your machine, learn the loop you will repeat daily, and understand the rules about branches, pull requests and the database that make changes here reviewable. | 30 min |

### Practice and reference

| # | Chapter | What you get | Time |
|---:|---|---|---:|
| 24 | [Exercises](24-exercises.md) | Learn by changing things. Four code exercises with verified model solutions, four reading exercises, and four design questions, in rising difficulty. | 3 to 6 hours for everything |
| 25 | [File map](25-file-map.md) | Every source and configuration file in the repository, with one line on what it does and the chapter that explains it. Tests sit next to their subject and are summarised, not listed one by one. | reference |
| 26 | [Glossary](26-glossary.md) | Every term of art used in this repository and tutorial, in alphabetical order, with a plain definition and where to read more. | reference |

*Reading the 25 timed chapters straight through is about **15 hours 5 minutes**; most people spread it over a week.*

---

## How the chapters are written

Each chapter has the same shape, so you always know where you are:

| Piece | What it gives you |
|---|---|
| A **header table** | What you will learn, what you should already know, how long it takes, which files it covers |
| **Theory first**, then **the code** | A concept is explained, then shown in the repository's real code |
| **Captioned excerpts** | A bold file path above a code block means the block is a **verbatim excerpt** of that file (checked by a script; see below). Blocks with no caption are illustrations |
| **Diagrams** | Mermaid diagrams (flowcharts, sequences, state machines) that GitHub renders in the page |
| **"Coming from C# / Angular"** | A quoted aside giving the nearest concept you know, and where the analogy breaks |
| **Callouts** | `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION` boxes for the things that bite |
| **Recap** and **Check yourself** | A summary, and questions with answers folded away so you can try first |

Real command output in the tutorial (API responses, test results, migration logs) was **captured by running the code**, not written from memory.

---

## What is real, and what is only a plan

This matters, because documentation that describes things the code does not do wastes your time.

| Topic | State |
|---|---|
| Go API, SQLite, migrations | **Built**, and deployed from a separate private repository |
| Notes (write, autosave, export, import) | **Built** |
| iPad support and side-by-side layouts | **Built** |
| Web export | **Built** (without notes) |
| **Desktop app (macOS, Windows, Linux)** | **Built, run on macOS only**: `desktop/` is a Tauri 2 shell around the web export, with notes (chapter [27](27-the-desktop-shell.md)). Windows and Linux are configured but not run. Installers, signing, store listings and the self-updater are **not built** (chapter [19](19-platforms-and-desktop.md) has the design and the options) |
| **Weeping Philosopher** (iPhone and iPad) | **Built and unit-tested, not seen on a screen.** Apple's model has never answered a request (the simulator's failed and the development Mac cannot run it). The path through a model of your own was run against a real Ollama server. Chapter [28](28-the-weeping-philosopher.md) says exactly what was and was not run |
| CI for the app | **Built** (`app-ci.yml`) |

Several chapters also list **rough edges** found while reading the code (a splash screen that still has the template's artwork, a `busy_timeout` that reaches only one pooled connection, a few unused template packages, and others). They are documented, not fixed: the tutorial changes no code.

---

## Keeping the tutorial honest

A tutorial that quotes code goes stale the day the code changes, so three tools live in [`tools/`](tools/):

```bash
python3 docs/tutorial/tools/check_tutorial.py
```

checks that every captioned excerpt is a verbatim excerpt of the file it names, that relative links and anchors resolve, that every chapter is linked here, that every source file is on the [file map](25-file-map.md), and that no unfinished markers are left. The numbers the chapters quote (files, lines, tests, imports between layers, diagrams, words) go stale whenever the app changes, and the checker cannot see them:

```bash
python3 docs/tutorial/tools/tutorial_numbers.py
```

measures each one, finds the sentence that quotes it and says which chapter and line is stale; `--write` replaces the stale numbers. It runs the app's tests itself, so run `npm ci` in `app/` first. The tests of both Python tools:

```bash
python3 -m unittest discover -s docs/tutorial/tools
```

And, with Node and the `mermaid` and `jsdom` packages installed somewhere (the header of the file explains how):

```bash
MERMAID_DIR=/path/to/folder node docs/tutorial/tools/check-mermaid.mjs docs/tutorial/*.md
```

parses every diagram with Mermaid's own parser, so a typo shows up here instead of as an error box on the page.

> [!IMPORTANT]
> **If you change code that a chapter quotes, run the checker and update the chapter in the same pull request.** The checker names the file and line of every excerpt that no longer matches, and the numbers tool names the chapter and line of every number that went stale.

### Snapshot

The excerpts were verified against the code at the tip of the pull-request stack (the desktop shell and its app-side changes, on top of the iPad and wide layouts, window-controls handling, the app icon and the App Store listing) on **2026-10-16**: Go 1.26.11, Expo SDK 57, React Native 0.86.3, React 19.2.3, Tauri 2.12 with Rust 1.99.1, and 70 passing Go tests (in the server, handler and store packages). The app's Jest figures are kept by `tools/tutorial_numbers.py`: 74 suites with 889 passing tests.

---

## A note on the repository's own rules

`AGENTS.md` at the repository root is the primary instruction for working here (stacked pull requests, detailed descriptions, database safety). It describes its owner as an Angular and C# developer who is new to React Native, Go and Rust, which is the reader this tutorial starts from. The *rules* in `AGENTS.md`, and the playbooks in `docs/agents/` that it points to, apply to you in full: chapter [23](23-working-in-this-repo.md) summarises them.
