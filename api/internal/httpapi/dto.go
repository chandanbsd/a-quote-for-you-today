package httpapi

import (
	"fmt"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
)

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

// themesOrEmpty turns a nil slice into an empty one. encoding/json writes a nil
// slice as null, and the app reads themes as a list. In C# terms: an
// uninitialised List<T> field would serialise as null too.
func themesOrEmpty(themes []string) []string {
	if themes == nil {
		return []string{}
	}
	return themes
}

func imageURL(q quote.Quote) *string {
	if !q.HasImage {
		return nil
	}
	url := fmt.Sprintf("/api/v1/quote/%d/image", q.ID)
	return &url
}
