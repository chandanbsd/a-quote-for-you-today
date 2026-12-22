package httpapi

import (
	"context"
	"encoding/json"
	"log"
	"net/http"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
)

// QuoteStore is everything the HTTP layer needs from the data layer.
// internal/store.Store satisfies this interface.
type QuoteStore interface {
	TodayQuote(ctx context.Context) (quote.Quote, error)
	History(ctx context.Context, before *string, limit int) (items []quote.Quote, nextCursor *string, err error)
	Image(ctx context.Context, id int64) (data []byte, contentType string, err error)
}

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

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		next.ServeHTTP(w, r)
	})
}

type errorResponse struct {
	Error string `json:"error"`
}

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
