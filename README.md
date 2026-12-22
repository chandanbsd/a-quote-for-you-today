# A Quote For You Today

One quote a day, with private notes that stay on your device.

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

The license does **not** cover the app's name or its icon (`app/assets/app.icon/`, the PNG icons
in `app/assets/images/` and `desktop/src-tauri/icons/`). Please give your own copy a different
name and icon.

Third-party parts keep their own licenses: the feather drawing is from Feather
([license](app/assets/images/FEATHER_LICENSE.txt)), and the EB Garamond font is under the SIL
Open Font License.
