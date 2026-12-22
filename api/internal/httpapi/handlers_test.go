package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
)

// fakeStore is a test double for QuoteStore. Each field controls what the
// corresponding method returns; later tasks add more fields as needed.
type fakeStore struct {
	todayQuote quote.Quote
	todayErr   error

	historyItems  []quote.Quote
	historyCursor *string
	historyErr    error

	imageData        []byte
	imageContentType string
	imageErr         error
}

func (f *fakeStore) TodayQuote(ctx context.Context) (quote.Quote, error) {
	return f.todayQuote, f.todayErr
}

func (f *fakeStore) History(ctx context.Context, before *string, limit int) ([]quote.Quote, *string, error) {
	return f.historyItems, f.historyCursor, f.historyErr
}

func (f *fakeStore) Image(ctx context.Context, id int64) ([]byte, string, error) {
	return f.imageData, f.imageContentType, f.imageErr
}

func TestHandleHealthz(t *testing.T) {
	srv := NewServer(&fakeStore{})
	req := httptest.NewRequest("GET", "/healthz", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if rec.Body.String() != "ok" {
		t.Fatalf("body = %q, want %q", rec.Body.String(), "ok")
	}
}

func TestCORSHeaderOnEveryResponse(t *testing.T) {
	srv := NewServer(&fakeStore{})
	req := httptest.NewRequest("GET", "/healthz", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Access-Control-Allow-Origin = %q, want %q", got, "*")
	}
}

func strPtr(s string) *string { return &s }

func TestHandleToday_SuccessWithAuthorAndImage(t *testing.T) {
	srv := NewServer(&fakeStore{
		todayQuote: quote.Quote{
			ID:       12,
			Text:     "The unexamined life is not worth living.",
			Author:   strPtr("Socrates"),
			HasImage: true,
		},
	})
	req := httptest.NewRequest("GET", "/api/v1/quote/today", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200, body: %s", rec.Code, rec.Body.String())
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["id"] != float64(12) {
		t.Errorf("id = %v", body["id"])
	}
	if body["author"] != "Socrates" {
		t.Errorf("author = %v", body["author"])
	}
	if body["image_url"] != "/api/v1/quote/12/image" {
		t.Errorf("image_url = %v", body["image_url"])
	}
}

func TestHandleToday_OmitsAuthorAndImageWhenAbsent(t *testing.T) {
	srv := NewServer(&fakeStore{
		todayQuote: quote.Quote{ID: 1, Text: "No author, no image.", HasImage: false},
	})
	req := httptest.NewRequest("GET", "/api/v1/quote/today", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if _, ok := body["author"]; ok {
		t.Errorf("expected no 'author' key, got %v", body["author"])
	}
	if _, ok := body["image_url"]; ok {
		t.Errorf("expected no 'image_url' key, got %v", body["image_url"])
	}
}

func TestHandleToday_NotFound(t *testing.T) {
	srv := NewServer(&fakeStore{todayErr: quote.ErrNotFound})
	req := httptest.NewRequest("GET", "/api/v1/quote/today", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 404 {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["error"] != "no quote available for today" {
		t.Errorf("error = %q", body["error"])
	}
}

func TestHandleToday_StoreError(t *testing.T) {
	srv := NewServer(&fakeStore{todayErr: errors.New("boom")})
	req := httptest.NewRequest("GET", "/api/v1/quote/today", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 500 {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["error"] != "internal error" {
		t.Errorf("error = %q", body["error"])
	}
}

func TestHandleHistory_Success(t *testing.T) {
	cursor := "2026-09-01"
	srv := NewServer(&fakeStore{
		historyItems: []quote.Quote{
			{ID: 12, Text: "A", Author: strPtr("Someone"), PublishedOn: strPtr("2026-09-05")},
			{ID: 11, Text: "B", HasImage: true, PublishedOn: strPtr("2026-09-04")},
		},
		historyCursor: &cursor,
	})
	req := httptest.NewRequest("GET", "/api/v1/quotes/history", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200, body: %s", rec.Code, rec.Body.String())
	}
	var body struct {
		Items []map[string]any `json:"items"`
		NextCursor *string     `json:"next_cursor"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if len(body.Items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(body.Items))
	}
	if body.Items[0]["published_on"] != "2026-09-05" {
		t.Errorf("items[0].published_on = %v", body.Items[0]["published_on"])
	}
	if body.Items[1]["image_url"] != "/api/v1/quote/11/image" {
		t.Errorf("items[1].image_url = %v", body.Items[1]["image_url"])
	}
	if body.NextCursor == nil || *body.NextCursor != cursor {
		t.Errorf("next_cursor = %v", body.NextCursor)
	}
}

func TestHandleHistory_EmptyReturnsEmptyArrayAndNullCursor(t *testing.T) {
	srv := NewServer(&fakeStore{historyItems: []quote.Quote{}})
	req := httptest.NewRequest("GET", "/api/v1/quotes/history", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if got := rec.Body.String(); got != `{"items":[],"next_cursor":null}`+"\n" {
		t.Fatalf("body = %q", got)
	}
}

func TestHandleHistory_StoreError(t *testing.T) {
	srv := NewServer(&fakeStore{historyErr: errors.New("boom")})
	req := httptest.NewRequest("GET", "/api/v1/quotes/history", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 500 {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
}

func TestParseLimit(t *testing.T) {
	cases := map[string]int{
		"":      20,
		"10":    10,
		"0":     20,
		"-5":    20,
		"abc":   20,
		"50":    50,
		"999":   50,
	}
	for raw, want := range cases {
		if got := parseLimit(raw); got != want {
			t.Errorf("parseLimit(%q) = %d, want %d", raw, got, want)
		}
	}
}

func TestHandleImage_Success(t *testing.T) {
	srv := NewServer(&fakeStore{
		imageData:        []byte{0xFF, 0xD8, 0xFF},
		imageContentType: "image/jpeg",
	})
	req := httptest.NewRequest("GET", "/api/v1/quote/12/image", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if got := rec.Header().Get("Content-Type"); got != "image/jpeg" {
		t.Errorf("Content-Type = %q", got)
	}
	if rec.Body.Bytes()[0] != 0xFF {
		t.Errorf("unexpected body: %v", rec.Body.Bytes())
	}
}

func TestHandleImage_NotFound(t *testing.T) {
	srv := NewServer(&fakeStore{imageErr: quote.ErrNotFound})
	req := httptest.NewRequest("GET", "/api/v1/quote/999/image", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 404 {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["error"] != "not found" {
		t.Errorf("error = %q", body["error"])
	}
}

func TestHandleImage_InvalidIdTreatedAsNotFound(t *testing.T) {
	srv := NewServer(&fakeStore{})
	req := httptest.NewRequest("GET", "/api/v1/quote/not-a-number/image", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 404 {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
}

func TestHandleImage_EmptyContentTypeFallsBackToSniffing(t *testing.T) {
	srv := NewServer(&fakeStore{
		imageData:        []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46},
		imageContentType: "",
	})
	req := httptest.NewRequest("GET", "/api/v1/quote/12/image", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 200 {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	got := rec.Header().Get("Content-Type")
	if got == "" {
		t.Fatal("Content-Type is empty, want a sniffed value")
	}
	if !strings.Contains(got, "image/") {
		t.Errorf("Content-Type = %q, want it to contain %q", got, "image/")
	}
}

func TestHandleImage_StoreError(t *testing.T) {
	srv := NewServer(&fakeStore{imageErr: errors.New("boom")})
	req := httptest.NewRequest("GET", "/api/v1/quote/1/image", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 500 {
		t.Fatalf("status = %d, want 500", rec.Code)
	}
}

func TestUnregisteredPath_ReturnsJSON404(t *testing.T) {
	srv := NewServer(&fakeStore{})
	req := httptest.NewRequest("GET", "/nope", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	if rec.Code != 404 {
		t.Fatalf("status = %d, want 404", rec.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["error"] != "not found" {
		t.Errorf("error = %q, want %q", body["error"], "not found")
	}
}

func TestHandleToday_IncludesUUID(t *testing.T) {
	srv := NewServer(&fakeStore{
		todayQuote: quote.Quote{ID: 12, UUID: "3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10", Text: "x"},
	})
	req := httptest.NewRequest("GET", "/api/v1/quote/today", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if body["uuid"] != "3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10" {
		t.Errorf("uuid = %v", body["uuid"])
	}
}

func TestHandleHistory_IncludesUUIDPerItem(t *testing.T) {
	srv := NewServer(&fakeStore{
		historyItems: []quote.Quote{
			{ID: 12, UUID: "3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10", Text: "A", PublishedOn: strPtr("2026-09-05")},
			{ID: 11, UUID: "9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33", Text: "B", PublishedOn: strPtr("2026-09-04")},
		},
	})
	req := httptest.NewRequest("GET", "/api/v1/quotes/history", nil)
	rec := httptest.NewRecorder()

	srv.ServeHTTP(rec, req)

	var body struct {
		Items []map[string]any `json:"items"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("unmarshal body: %v", err)
	}
	if len(body.Items) != 2 {
		t.Fatalf("expected 2 items, got %d", len(body.Items))
	}
	if body.Items[0]["uuid"] != "3f2b8c1e-5d44-4a1b-9a6e-0c7d2e9f1a10" {
		t.Errorf("items[0].uuid = %v", body.Items[0]["uuid"])
	}
	if body.Items[1]["uuid"] != "9c1d7e52-0b3a-4f6e-8d21-5a7b9c0e4f33" {
		t.Errorf("items[1].uuid = %v", body.Items[1]["uuid"])
	}
}
