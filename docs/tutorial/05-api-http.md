# 05 · The HTTP layer

> Routes, handlers, JSON shapes and one piece of middleware: everything between a socket and the store, with real requests and responses.

| | |
|---|---|
| **You will learn** | How `net/http` models a server · Go 1.22 route patterns · DTOs and JSON tags · how handlers map errors to status codes · middleware as a wrapper · the exact contract the app relies on |
| **You should already know** | Chapters [2](02-go-for-csharp-developers.md) and [3](03-api-architecture.md) |
| **Reading time** | about 30 minutes |
| **Code touched** | `api/internal/httpapi/server.go`, `handlers.go`, `dto.go` |

---

## 1. HTTP in Go: two types and one interface

Everything in `net/http` rests on this:

```go
type Handler interface {
    ServeHTTP(w ResponseWriter, r *Request)
}
```

| Go | What it is | ASP.NET Core |
|---|---|---|
| `http.Handler` | "Something that answers a request" | `RequestDelegate` / middleware / endpoint |
| `http.HandlerFunc` | An adapter so a plain function can be a `Handler` | A lambda passed to `MapGet` |
| `http.ResponseWriter` (`w`) | Where you write headers, status and body | `HttpResponse` |
| `*http.Request` (`r`) | The incoming request: method, URL, headers, body, `Context()` | `HttpRequest` |
| `http.ServeMux` | The router | Endpoint routing |
| `http.Server` | Listens, applies timeouts, calls the handler | Kestrel |

Two important differences from ASP.NET Core:

1. **There is no model binding and no result type.** A handler does not *return* anything. It writes to `w` (headers first, then status, then body) and returns.
2. **There is no `[FromQuery]`, `[FromRoute]` or validation attribute.** You read `r.URL.Query().Get("limit")` and `r.PathValue("id")` and validate by hand.

> [!IMPORTANT]
> **Order matters when writing a response.** Set headers, then call `w.WriteHeader(status)`, then write the body. Once you write the body the status is fixed at 200 and later header changes are ignored. `writeJSON` in this repo follows that order, and it is a classic first-day Go bug.

---

## 2. The router

**`api/internal/httpapi/server.go`**

```go
// NewServer builds the API's HTTP handler, routing all endpoints defined
// in the design spec.
func NewServer(store QuoteStore) http.Handler {
	h := &handler{store: store}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/v1/quote/today", h.handleToday)
	mux.HandleFunc("GET /api/v1/quotes/history", h.handleHistory)
	mux.HandleFunc("GET /api/v1/quote/{id}/image", h.handleImage)
	mux.HandleFunc("GET /healthz", h.handleHealthz)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "not found")
	})
	return withCORS(mux)
}
```

### 2.1 Pattern syntax (Go 1.22 and later)

A pattern is `"[METHOD ]/path"`:

| Piece | Meaning | Example |
|---|---|---|
| `GET ` prefix | Only that method (also matches `HEAD`) | `"GET /healthz"` |
| Literal segments | Must match exactly | `/api/v1/quote/today` |
| `{name}` | A wildcard for one path segment, read with `r.PathValue("name")` | `/api/v1/quote/{id}/image` |
| `"/"` | Matches **everything** not matched by a more specific pattern | the catch-all |

When several patterns match, the **most specific wins**. That is why `GET /api/v1/quote/today` beats the `/` catch-all.

### 2.2 The catch-all, and a surprise it causes

The final `"/"` handler returns a JSON error for any unknown URL, so clients never get a plain-text 404 page. It has a side effect I checked on the running server:

```text
$ curl -si -X POST localhost:8099/api/v1/quote/today
HTTP/1.1 404 Not Found
Content-Type: application/json
{"error":"not found"}
```

A `POST` to a real path answers **404, not 405**. Because `"/"` matches every method, Go never reaches its built-in "method not allowed" logic. Without the catch-all, the same request gets:

```text
POST  /api/v1/quote/today -> 405  Allow="GET, HEAD"
```

For a public read-only API either answer is acceptable, and the uniform JSON is friendlier to the app. It is worth knowing which one you have.

> **Coming from C#:** in ASP.NET Core minimal APIs, `MapGet` on a path with a `POST` request also returns 405 by default. Go gets there too, and this repo trades it for consistent JSON bodies.

---

## 3. The contract

| | `GET /api/v1/quote/today` | `GET /api/v1/quotes/history` | `GET /api/v1/quote/{id}/image` | `GET /healthz` |
|---|---|---|---|---|
| **Purpose** | The current quote | Older quotes, newest first | The picture bytes | Liveness probe |
| **Query** | none | `limit` (default 20, max 50), `before` (a `YYYY-MM-DD` cursor) | none | none |
| **200 body** | one quote object | `{ items: […], next_cursor }` | raw image, `Content-Type` from the row | the text `ok` |
| **404** | no eligible quote | n/a (an empty list is a 200) | bad id, unknown id, or no picture | n/a |
| **500** | `{"error":"internal error"}` | same | same | n/a |
| **Used by** | Today tab | History tab | any `image_url` | Caddy, the deploy |

### Real responses

Captured from the built server against a scratch database (not the dev database). The `today`, `history` and image captures were redone when themes were added: one quote carries the theme `wisdom` and the other none, and the `Date` header is left out. The `healthz` and 404 captures were not redone, because those responses did not change.

```text
$ curl -si localhost:8099/healthz
HTTP/1.1 200 OK
Access-Control-Allow-Origin: *
Content-Type: text/plain
Content-Length: 2

ok
```

```text
$ curl -si localhost:8099/api/v1/quote/today
HTTP/1.1 200 OK
Access-Control-Allow-Origin: *
Content-Type: application/json
Content-Length: 166

{"id":3,"uuid":"ad2af54b-8869-4010-965f-dc69914c878a","text":"Well begun is half done.","author":"Aristotle","image_url":"/api/v1/quote/3/image","themes":["wisdom"]}
```

```text
$ curl -s "localhost:8099/api/v1/quotes/history?limit=2"
{"items":[
  {"id":3,"uuid":"ad2af54b-8869-4010-965f-dc69914c878a","text":"Well begun is half done.","author":"Aristotle","image_url":"/api/v1/quote/3/image","published_on":"2026-10-15","themes":["wisdom"]},
  {"id":2,"uuid":"466cd1f6-c9c3-4545-9539-1b4f7b913294","text":"We are what we repeatedly do.","author":"Will Durant","published_on":"2026-10-14","themes":[]}
],"next_cursor":"2026-10-14"}
```

*(The response is a single line; it is broken up here for reading.)* Notice that quote 2 has **no `image_url` key at all**, rather than `"image_url": null`, but it **does** have `"themes":[]`: a list is always sent, even when it is empty. Section 4 explains both.

```text
$ curl -si localhost:8099/api/v1/quote/3/image -o /dev/null -D -
HTTP/1.1 200 OK
Content-Type: image/png
Content-Length: 68
```

```text
$ curl -si localhost:8099/api/v1/quote/2/image
HTTP/1.1 404 Not Found
Content-Type: application/json

{"error":"not found"}
```

### Edge cases (all observed)

| Request | Result | Why |
|---|---|---|
| `…/history` | up to 20 items | `defaultHistoryLimit` |
| `?limit=0`, `?limit=-3`, `?limit=abc` | the default (20) | `parseLimit` falls back instead of erroring |
| `?limit=999` | at most 50 | clamped to `maxHistoryLimit` |
| `?before=garbage` | the **first** page | string comparison: `'2026…' < 'garbage'` is true for every row |
| `?before=2026-10-15` | rows strictly **older** than that date | the query uses `<`, not `<=` |
| `/api/v1/quote/abc/image` | 404 | the id does not parse, so it cannot exist |

---

## 4. DTOs: the shape on the wire

The JSON the app sees is **not** the domain struct. A separate "data transfer object" describes exactly what leaves the building.

**`api/internal/httpapi/dto.go`**

```go
type todayResponse struct {
	ID       int64   `json:"id"`
	UUID     string  `json:"uuid"`
	Text     string  `json:"text"`
	Author   *string `json:"author,omitempty"`
	ImageURL *string `json:"image_url,omitempty"`
	// Themes is always present, as [] when the quote has none. Older apps ignore it.
	Themes []string `json:"themes"`
}

type historyItem struct {
	ID          int64    `json:"id"`
	UUID        string   `json:"uuid"`
	Text        string   `json:"text"`
	Author      *string  `json:"author,omitempty"`
	ImageURL    *string  `json:"image_url,omitempty"`
	PublishedOn string   `json:"published_on"`
	Themes      []string `json:"themes"`
}

type historyResponse struct {
	Items      []historyItem `json:"items"`
	NextCursor *string       `json:"next_cursor"`
}
```

### 4.1 Struct tags

The backtick strings are **struct tags**: metadata the `encoding/json` package reads by reflection. The name before the comma is the JSON key; `omitempty` means "leave the key out when the value is empty".

| Go | JSON when set | JSON when nil / empty | C# analogue |
|---|---|---|---|
| ``Author *string `json:"author,omitempty"` `` | `"author":"Socrates"` | key **absent** | `[JsonPropertyName("author")]` + `DefaultIgnoreCondition = WhenWritingNull` |
| ``NextCursor *string `json:"next_cursor"` `` | `"next_cursor":"2026-10-14"` | `"next_cursor":null` | no `omitempty`, so it serialises as `null` |
| ``Items []historyItem `json:"items"` `` | `[ … ]` | `null` if the slice is **nil**, `[]` if empty | |
| ``Themes []string `json:"themes"` `` | `"themes":["wisdom"]` | `null` if the slice is nil, so the handler sends `[]` (section 4.2) | |

The deliberate choices:

- **`author` and `image_url` are omitted when missing**, which keeps responses small and means a client can write `quote.author ?? null`.
- **`next_cursor` is always present**, and `null` means "that was the last page". An absent key and a null value mean different things to a client, so this one is always sent.
- **`items` is never `null`**: the handler builds it with `make(…, 0, n)`, and a test (`TestHandleHistory_EmptyReturnsEmptyArrayAndNullCursor`) pins the exact bytes `{"items":[],"next_cursor":null}`.
- **`themes` is never `null` either.** The store leaves a quote nobody tagged with a `nil` list, which Go treats as empty but `encoding/json` writes as `null`. The app reads `themes` as a list, so `themesOrEmpty` swaps in `[]string{}`, and tests pin `"themes":[]` for Today and for an untagged History item.

### 4.2 Why the domain type is not serialised directly

| `quote.Quote` (domain) | JSON (DTO) | Conversion |
|---|---|---|
| `HasImage bool`, `ImageContentType *string` | `image_url` (a path, or absent) | `imageURL(q)` builds `/api/v1/quote/{id}/image` only when `HasImage` |
| `PublishedOn *string` | `published_on` (string, always present in history) | `""` if nil (cannot happen for history rows: the query requires it) |
| `Themes []string` (nil when untagged) | `themes` (always a list) | `themesOrEmpty(q.Themes)` |
| Field names in `PascalCase` | `snake_case` keys | struct tags |
| Everything the store knows | Only what the client needs | the DTO lists the fields |

**`api/internal/httpapi/dto.go`**

```go
func themesOrEmpty(themes []string) []string {
	if themes == nil {
		return []string{}
	}
	return themes
}
```

**`api/internal/httpapi/dto.go`**

```go
func imageURL(q quote.Quote) *string {
	if !q.HasImage {
		return nil
	}
	url := fmt.Sprintf("/api/v1/quote/%d/image", q.ID)
	return &url
}
```

The API returns a **relative** URL, not an absolute one. It does not know its own public hostname (that belongs to Caddy). The app prepends its configured base URL (`resolveImageUrl`, chapter [11](11-fetching-data.md)).

> [!NOTE]
> Adding a field is **additive**: older app builds ignore unknown JSON keys, which is exactly how `uuid` was introduced (chapter [4](04-api-database.md)). Removing or renaming a field would break installed apps, so that is a versioned `/api/v2` decision, not a refactor.

---

## 5. The handlers

### 5.1 `handleToday`

**`api/internal/httpapi/handlers.go`**

```go
func (h *handler) handleToday(w http.ResponseWriter, r *http.Request) {
	q, err := h.store.TodayQuote(r.Context())
	if errors.Is(err, quote.ErrNotFound) {
		writeError(w, http.StatusNotFound, "no quote available for today")
		return
	}
	if err != nil {
		log.Printf("httpapi: today: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}
	writeJSON(w, http.StatusOK, todayResponse{
		ID:       q.ID,
		UUID:     q.UUID,
		Text:     q.Text,
		Author:   q.Author,
		ImageURL: imageURL(q),
		Themes:   themesOrEmpty(q.Themes),
	})
}
```

The shape repeats in every handler: **call the store → translate each kind of error → write the success value**. Three exits, each with early `return`. There is no `else`, so the happy path reads straight down the left margin.

### 5.2 `handleHistory` and `parseLimit`

**`api/internal/httpapi/handlers.go`**

```go
const (
	defaultHistoryLimit = 20
	maxHistoryLimit     = 50
)

func parseLimit(raw string) int {
	if raw == "" {
		return defaultHistoryLimit
	}
	n, err := strconv.Atoi(raw)
	if err != nil || n <= 0 {
		return defaultHistoryLimit
	}
	if n > maxHistoryLimit {
		return maxHistoryLimit
	}
	return n
}
```

This is input validation done the **forgiving** way: bad input never causes a 400; it is replaced with a safe value. `strconv.Atoi` is Go's `int.TryParse`, but it returns the error instead of a bool.

**`api/internal/httpapi/handlers.go`**

```go
	limit := parseLimit(r.URL.Query().Get("limit"))
	var before *string
	if b := r.URL.Query().Get("before"); b != "" {
		before = &b
	}

	items, nextCursor, err := h.store.History(r.Context(), before, limit)
```

`before` is a `*string` so "not provided" (nil) is distinct from "provided but empty". The store treats nil as "first page".

**`api/internal/httpapi/handlers.go`**

```go
	respItems := make([]historyItem, 0, len(items))
	for _, q := range items {
		publishedOn := ""
		if q.PublishedOn != nil {
			publishedOn = *q.PublishedOn
		}
		respItems = append(respItems, historyItem{
			ID:          q.ID,
			UUID:        q.UUID,
			Text:        q.Text,
			Author:      q.Author,
			ImageURL:    imageURL(q),
			PublishedOn: publishedOn,
			Themes:      themesOrEmpty(q.Themes),
		})
	}
	writeJSON(w, http.StatusOK, historyResponse{Items: respItems, NextCursor: nextCursor})
```

This is the "mapping loop" that LINQ's `Select` would replace in C#: `items.Select(q => new HistoryItem { … })`. In Go it is a `for` loop that appends. It is more lines and every one of them is obvious.

### 5.3 `handleImage`

**`api/internal/httpapi/handlers.go`**

```go
func (h *handler) handleImage(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
```

`r.PathValue("id")` reads the `{id}` wildcard from the pattern. A non-numeric id **cannot** exist, so the honest answer is 404 rather than 400.

**`api/internal/httpapi/handlers.go`**

```go
	if contentType == "" {
		contentType = http.DetectContentType(data)
	}
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(http.StatusOK)
	w.Write(data)
```

If the row has no stored content type, Go **sniffs** it from the first bytes (`DetectContentType` recognises JPEG, PNG, GIF and many others). Headers are set, *then* `WriteHeader`, *then* the body.

### 5.4 The two helpers every handler uses

**`api/internal/httpapi/server.go`**

```go
func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("httpapi: encode response: %v", err)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, errorResponse{Error: message})
}
```

- `v any` is "any type" (an alias for `interface{}`): the closest thing to `object`. It lets one helper serialise every DTO.
- **Every error has the same shape**: `{"error": "…"}`. The app can handle all failures with one code path.
- If encoding fails *after* the status was written, all you can do is log it. By then the client already has a 200.

---

## 6. Middleware

**`api/internal/httpapi/server.go`**

```go
func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		next.ServeHTTP(w, r)
	})
}
```

This is the whole middleware idea in Go: **a function that takes a handler and returns a handler** that does something and then (usually) calls the original.

```mermaid
flowchart LR
  req["request"] --> cors["withCORS<br/>sets the header"]
  cors --> mux["ServeMux<br/>picks the handler"]
  mux --> h["handleToday ..."]
  h --> res["response"]
```

| ASP.NET Core | Go |
|---|---|
| `app.Use(async (ctx, next) => { …; await next(); })` | `func(next http.Handler) http.Handler { … next.ServeHTTP(w, r) }` |
| Pipeline built with `app.Use…` calls in order | Wrappers nested by hand: `withLogging(withCORS(mux))` |
| Short-circuit by not calling `next()` | Short-circuit by not calling `next.ServeHTTP` |

**What is CORS and why is `*` right here?** A browser refuses to let a web page from one origin read responses from another unless the server says it may. A *native* app has no such rule, but the **web export** of this app runs in a browser, so the API must send `Access-Control-Allow-Origin`. `*` ("any origin") is safe because the data is public and the API uses no cookies or credentials. Because the wrapper sits *outside* the router, the header is on **every** response, 404s included (see the curl transcripts above). A test pins it:

**`api/internal/httpapi/handlers_test.go`**

```go
func TestCORSHeaderOnEveryResponse(t *testing.T) {
	srv := NewServer(&fakeStore{})
	req := httptest.NewRequest("GET", "/healthz", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want %q", got, "*")
	}
}
```

> [!NOTE]
> Only "simple" requests (a `GET` with no custom headers) work with this single header. A cross-origin call that sends `Authorization` or a JSON body would trigger an `OPTIONS` **preflight**, which this middleware does not answer. Fine today; relevant the day a write endpoint appears.

---

## 7. What would break the app?

The app (chapter [11](11-fetching-data.md)) depends on these facts. Changing any of them is a breaking change:

| Fact | Depended on by |
|---|---|
| `GET /api/v1/quote/today` returns `id`, `text`, optional `author` and `image_url`, and `uuid` | the Today screen; notes (`uuid` is the key) |
| `history.items[]` also has `published_on`; `next_cursor` is a string or `null` | History paging |
| Today and every history item carry `themes`, a list of lower-case words, `[]` when the quote has none (new: an app older than this field ignores it) | the Weeping Philosopher tab, once it lands |
| `image_url` is a **path**, resolved against the same base URL | image display |
| Errors are `{"error": string}` with a non-2xx status | the app only checks `response.ok` |
| `uuid` is lowercase 8-4-4-4-12 | the notes engine's strict validator (chapter [12](12-notes-core.md)) |

---

## Recap

- A Go HTTP server is `Server` → `Handler`. A handler writes to `w`; it does not return a value.
- `ServeMux` patterns carry the method and `{wildcards}`; the most specific wins; a `"/"` catch-all gives uniform JSON 404s (and turns 405 into 404).
- DTOs with struct tags define the wire format: pointers plus `omitempty` for optional keys, `make` so lists are `[]`.
- Handlers follow one shape: call the store, translate errors with `errors.Is`, write JSON.
- Middleware is a function from handler to handler.
- CORS `*` exists for the web export.

## Check yourself

<details>
<summary>1. What status does <code>GET /api/v1/quote/not-a-number/image</code> return, and why?</summary>

404 with `{"error":"not found"}`. The id cannot be parsed, so no such quote can exist; the handler treats it as "not found" rather than "bad request".
</details>

<details>
<summary>2. A quote has no author. Is the response <code>"author": null</code> or no <code>author</code> key?</summary>

No key. The field is a `*string` with `omitempty`, and a nil pointer is omitted. (`next_cursor`, by contrast, has no `omitempty` and is sent as `null`.)
</details>

<details>
<summary>3. Why do all handlers log the internal error but send only <code>"internal error"</code>?</summary>

To avoid leaking implementation details (SQL, file paths) to callers while still recording the real cause in the server log.
</details>

<details>
<summary>4. You add <code>mux.HandleFunc("POST /api/v1/notes", …)</code>. A browser web app on another origin now calls it with a JSON body. What else must you add?</summary>

An answer to the CORS **preflight** `OPTIONS` request, with `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers`. `withCORS` today only sets `Allow-Origin`.
</details>

---

**Next:** [Chapter 06 · Testing the API](06-api-tests.md)
