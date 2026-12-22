# API (Go and SQLite)

The root `AGENTS.md` applies: explain Go ideas, stack the PRs, verify. This file holds what is specific to `api/`.

- **The API is read-only, with no sign-in, by design** (`api/README.md`). Add a write endpoint only when the owner asks; the small attack surface is the point.
- **The JSON is a contract** with the app and the desktop shell. Ship a change to a response as a stack, API first and app next, and say in the PR descriptions which must be deployed before which.
- **Log errors, not requests.** The handlers log failures only, and the proxy has no access log. The store listing's App Privacy answer ("Data Not Collected") and the privacy policy rest on that. A new log line of request data, analytics or an access log changes those answers; change them in the same PR (`docs/agents/dependencies-and-security.md`).
- **`published_on` is a date written `YYYY-MM-DD`.** The queries serve a row only when `date(published_on) = published_on`; any other text (for example `19th September 2028`) is hidden, not an error, so a hand-run INSERT with a badly written date silently never shows. Migration `0003` converted the readable ones. Check a new date with `SELECT date('<the text>');` (it must print the same text).
- **A quote's `uuid` is its identity** (migration `0002`). Notes are keyed on it, the database's integer `id` is reused after a restore and is not an identity, and a deployment without the migration hides Notes in the app.
- **The `go` line of `go.mod` is the Go version** that CI installs and the container build needs. A bump is a one-line PR that also updates the Go version the tutorial states.
- **Sample data comes from `go run ./cmd/seed`, never from a migration**: production runs every migration. Test on a copy of the database (root `AGENTS.md` §5).
- Run `govulncheck ./...` as CI does, with `GOTOOLCHAIN=go<the version in go.mod>`.
- **A quote's themes are hand-tagged and keyed on its `uuid`** (migration `0004`, table `quote_themes`). The API only reads them: one extra query per page (`attachThemes`), and `themes` is always sent as a list, `[]` when empty, never `null`. The store never turns foreign keys on, so code that deletes a quote must delete its tags, as `cmd/seed -clear` does. A test of a migration's `Down` must migrate `goose.UpTo` that version first: `goose down` reverts the newest applied one, and `0004`'s refuses on purpose (the tags cannot be rebuilt).
