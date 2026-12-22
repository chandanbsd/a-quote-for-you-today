package httpapi

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/quote"
)

type handler struct {
	store QuoteStore
}

func (h *handler) handleHealthz(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/plain")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte("ok"))
}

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

func (h *handler) handleHistory(w http.ResponseWriter, r *http.Request) {
	limit := parseLimit(r.URL.Query().Get("limit"))
	var before *string
	if b := r.URL.Query().Get("before"); b != "" {
		before = &b
	}

	items, nextCursor, err := h.store.History(r.Context(), before, limit)
	if err != nil {
		log.Printf("httpapi: history: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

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
}

func (h *handler) handleImage(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		writeError(w, http.StatusNotFound, "not found")
		return
	}

	data, contentType, err := h.store.Image(r.Context(), id)
	if errors.Is(err, quote.ErrNotFound) {
		writeError(w, http.StatusNotFound, "not found")
		return
	}
	if err != nil {
		log.Printf("httpapi: image: %v", err)
		writeError(w, http.StatusInternalServerError, "internal error")
		return
	}

	if contentType == "" {
		contentType = http.DetectContentType(data)
	}
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(http.StatusOK)
	w.Write(data)
}
