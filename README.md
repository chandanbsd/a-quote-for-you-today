# A Quote For You Today

<a href="https://apps.apple.com/app/id6822142409">
  <img src="docs/media/banner.jpg" alt="A quote for you, today. Read it. Write what it makes you think. Your notes stay on your device." width="100%">
</a>

<p align="center">
  <b>One quote a day, with private notes that stay on your device.</b><br>
  Free on iPhone, iPad and Mac. No account, no ads, no analytics.
</p>

<table align="center">
  <tr>
    <td align="center"><b>iPhone</b><br><br><a href="https://apps.apple.com/app/id6822142409?platform=iphone"><img src="docs/media/app-store-badge.svg" alt="Download on the App Store for iPhone" height="44"></a></td>
    <td align="center"><b>iPad</b><br><br><a href="https://apps.apple.com/app/id6822142409?platform=ipad"><img src="docs/media/app-store-badge.svg" alt="Download on the App Store for iPad" height="44"></a></td>
    <td align="center"><b>Mac</b><br><br><a href="https://apps.apple.com/app/id6822142409?platform=mac"><img src="docs/media/mac-app-store-badge.svg" alt="Download on the Mac App Store for Mac" height="44"></a></td>
  </tr>
</table>

<p align="center">
  <a href="https://github.com/chandanbsd/a-quote-for-you-today/actions/workflows/ci.yml"><img src="https://github.com/chandanbsd/a-quote-for-you-today/actions/workflows/ci.yml/badge.svg?branch=main" alt="API checks"></a>
  <a href="https://github.com/chandanbsd/a-quote-for-you-today/actions/workflows/app-ci.yml"><img src="https://github.com/chandanbsd/a-quote-for-you-today/actions/workflows/app-ci.yml/badge.svg?branch=main" alt="App checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a>
</p>

## See it

<p align="center">
  <img src="docs/media/demo-iphone.gif" alt="Demo on iPhone: today's quote, scrolling through History, opening a quote, writing a note and finding it under Notes" width="300">
</p>

| Today | History | A quote | Your note | All notes |
|:---:|:---:|:---:|:---:|:---:|
| <img src="docs/media/iphone-today.jpg" alt="Today's quote, full screen over a night sky" width="160"> | <img src="docs/media/iphone-history.jpg" alt="Earlier quotes as dated cards" width="160"> | <img src="docs/media/iphone-quote.jpg" alt="One quote opened full screen over misty hills" width="160"> | <img src="docs/media/iphone-write-a-note.jpg" alt="A saved note under its quote" width="160"> | <img src="docs/media/iphone-notes.jpg" alt="The Notes list with Export and Import" width="160"> |

On iPad, a wide window puts the list and the quote side by side.

| History | Notes |
|:---:|:---:|
| <img src="docs/media/ipad-history.jpg" alt="iPad: the history list beside an opened quote"> | <img src="docs/media/ipad-notes.jpg" alt="iPad: the notes list beside an opened note"> |

## What it does

- **Today:** a new quote every day, full screen, some with artwork.
- **History:** browse earlier days and open any quote again.
- **Notes:** one private note for each quote, saved as you type.
- **Backup:** export your notes to a file and import them on another device. Importing never removes a note.
- **Privacy:** notes are never uploaded. The app fetches quotes and needs an internet connection to do it.

## Download

Free on the App Store:

| Device | Needs | Link |
|---|---|---|
| iPhone | iOS 16.4 or later | [Download for iPhone](https://apps.apple.com/app/id6822142409?platform=iphone) |
| iPad | iPadOS 16.4 or later | [Download for iPad](https://apps.apple.com/app/id6822142409?platform=ipad) |
| Mac | Apple silicon (M1 or later), macOS 12 or later. It runs the iPad app | [Download for Mac](https://apps.apple.com/app/id6822142409?platform=mac) |

The Android, web and desktop (Tauri) versions can be built from this repository.

## How it fits together

```mermaid
flowchart LR
    subgraph device["Your device"]
        app["Expo / React Native app"]
        notes[("Notes file")]
        app <--> notes
    end
    desktop["Tauri desktop window"] -. "shows the web build of" .-> app
    app -- "GET quotes and pictures" --> api["Go API"]
    api --> db[("SQLite")]
```

## What is in this repository

| Folder | What it is |
|---|---|
| [`api/`](api/README.md) | A small read-only API in Go over a SQLite file |
| [`app/`](app/) | The app, in Expo and React Native, for iPhone, iPad, Android and the web |
| [`desktop/`](desktop/README.md) | A Tauri (Rust) window around the app's web build |
| [`docs/tutorial/`](docs/tutorial/README.md) | A guided tour of the whole codebase, for someone who knows Angular and C# |

## Run it locally

Start the API with some sample quotes:

```bash
cd api
go run ./cmd/seed -db ./data/quotes.db
DATABASE_PATH=./data/quotes.db go run ./cmd/server
```

In a second terminal, start the app:

```bash
cd app
cp .env.example .env
npm ci
npx expo start
```

The app reads the API's address from `EXPO_PUBLIC_API_BASE_URL`; `app/.env.example` explains
which address a simulator, an emulator and a real phone need.

## If you build your own copy

`app/eas.json`, `app/app.json` and `desktop/src-tauri/tauri.conf.json` name the author's API
address, app identifier and Expo and App Store project IDs. Replace them with your own.

Deployment is not part of this repository.

## License

The code and documentation are under the [MIT License](LICENSE).

The license does **not** cover the app's name, its icon (`app/assets/app.icon/`, the PNG icons
in `app/assets/images/` and `desktop/src-tauri/icons/`) or its promotional artwork, screenshots
and demo (`docs/media/`). Please give your own copy a different name and icon.

Apple, the Apple logo, iPhone, iPad and Mac are trademarks of Apple Inc. App Store and Mac App
Store are service marks of Apple Inc. The download badges are Apple's and are used under its
marketing guidelines.

Third-party parts keep their own licenses: the feather drawing is from Feather
([license](app/assets/images/FEATHER_LICENSE.txt)), and the EB Garamond font is under the SIL
Open Font License.
