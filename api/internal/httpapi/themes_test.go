package httpapi

import (
	"encoding/json"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
)

// get runs one request against the API and returns the status, raw body and decoded body.
func get(t *testing.T, store QuoteStore, path string) (string, map[string]any) {
	t.Helper()
	rec := httptest.NewRecorder()
	NewServer(store).ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	if rec.Code != 200 {
		t.Fatalf("GET %s: status %d, body %s", path, rec.Code, rec.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal %s: %v", path, err)
	}
	return rec.Body.String(), body
}

func TestHandleToday_IncludesTheQuotesThemes(t *testing.T) {
	_, body := get(t, &fakeStore{
		todayQuote: quote.Quote{ID: 1, Text: "Hope.", Themes: []string{"happiness", "hope"}},
	}, "/api/v1/quote/today")

	want := []any{"happiness", "hope"}
	if !reflect.DeepEqual(body["themes"], want) {
		t.Errorf("themes = %v, want %v", body["themes"], want)
	}
}

// Go encodes a nil slice as null. The app reads themes as a list, so an untagged
// quote must go out as an empty list, never null.
func TestHandleToday_SendsAnEmptyListNotNullWhenThereAreNoThemes(t *testing.T) {
	raw, body := get(t, &fakeStore{
		todayQuote: quote.Quote{ID: 1, Text: "Untagged.", Themes: nil},
	}, "/api/v1/quote/today")

	if !strings.Contains(raw, `"themes":[]`) {
		t.Errorf("body = %s, want it to contain \"themes\":[]", raw)
	}
	if got, ok := body["themes"].([]any); !ok || len(got) != 0 {
		t.Errorf("themes = %#v, want an empty list", body["themes"])
	}
}

func TestHandleHistory_IncludesEachItemsThemes(t *testing.T) {
	_, body := get(t, &fakeStore{
		historyItems: []quote.Quote{
			{ID: 2, Text: "Tagged.", PublishedOn: strPtr("2026-10-02"), Themes: []string{"death", "philosophy"}},
			{ID: 1, Text: "Untagged.", PublishedOn: strPtr("2026-10-01")},
		},
	}, "/api/v1/quotes/history")

	items := body["items"].([]any)
	first := items[0].(map[string]any)["themes"]
	second := items[1].(map[string]any)["themes"]
	if want := []any{"death", "philosophy"}; !reflect.DeepEqual(first, want) {
		t.Errorf("first item themes = %v, want %v", first, want)
	}
	if got, ok := second.([]any); !ok || len(got) != 0 {
		t.Errorf("second item themes = %#v, want an empty list, not null", second)
	}
}

func TestHandleHistory_SendsAnEmptyListNotNullForAnUntaggedItem(t *testing.T) {
	raw, _ := get(t, &fakeStore{
		historyItems: []quote.Quote{{ID: 1, Text: "Untagged.", PublishedOn: strPtr("2026-10-01")}},
	}, "/api/v1/quotes/history")

	if !strings.Contains(raw, `"themes":[]`) || strings.Contains(raw, `"themes":null`) {
		t.Errorf("body = %s, want \"themes\":[] and no null", raw)
	}
}
