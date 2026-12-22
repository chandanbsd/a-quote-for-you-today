package quote

import "errors"

// ErrNotFound is returned by store implementations when no matching row
// exists.
var ErrNotFound = errors.New("not found")

// Quote is the shared domain type returned by the store and consumed by
// the HTTP layer. Dates are ISO strings ("YYYY-MM-DD"), never time.Time —
// SQLite has no native date type and string comparison already sorts
// them correctly.
type Quote struct {
	ID               int64
	UUID             string
	Text             string
	Author           *string
	HasImage         bool
	ImageContentType *string
	PublishedOn      *string
	// Themes are the lower-case words the owner tagged this quote with, such as
	// "hope" or "philosophy", sorted. A quote nobody tagged has none: the slice is
	// nil, which Go treats as an empty list (the HTTP layer sends it as []).
	Themes []string
}
