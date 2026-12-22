package main

import (
	"bytes"
	"context"
	"database/sql"
	"image/color"
	"image/png"
	"testing"

	"github.com/chandanbsd/a-quote-for-you-today/api/internal/store"
)

func TestRenderImage_IsAPNGOfTheRequestedSize(t *testing.T) {
	data, err := renderImage(imageSpec{width: 300, height: 200, top: rgb(10, 20, 30), bottom: rgb(200, 210, 220)})
	if err != nil {
		t.Fatalf("renderImage: %v", err)
	}

	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("not a PNG: %v", err)
	}
	if cfg.Width != 300 || cfg.Height != 200 {
		t.Fatalf("size = %dx%d, want 300x200", cfg.Width, cfg.Height)
	}
}

func TestRenderImage_RunsFromTheTopColourToTheBottomColour(t *testing.T) {
	top, bottom := rgb(10, 20, 30), rgb(200, 210, 220)
	data, err := renderImage(imageSpec{width: 100, height: 100, top: top, bottom: bottom})
	if err != nil {
		t.Fatalf("renderImage: %v", err)
	}

	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	// The left edge is clear of the disc in the middle.
	if got := color.RGBAModel.Convert(img.At(0, 0)); got != color.Color(top) {
		t.Errorf("first row = %v, want %v", got, top)
	}
	if got := color.RGBAModel.Convert(img.At(0, 99)); got != color.Color(bottom) {
		t.Errorf("last row = %v, want %v", got, bottom)
	}
}

func TestRenderImage_RejectsAnEmptySize(t *testing.T) {
	if _, err := renderImage(imageSpec{width: 0, height: 100}); err == nil {
		t.Fatal("want an error for a zero width, got none")
	}
}

func TestAddSeedQuotes_StoresTheImageAndItsContentType(t *testing.T) {
	db, _ := openTestDB(t)
	quotes := []seedQuote{
		{
			uuid:    "5eed0000-0000-4000-8000-000000000001",
			text:    "With a picture.",
			daysAgo: 0,
			image:   &imageSpec{width: 120, height: 80, top: rgb(1, 2, 3), bottom: rgb(4, 5, 6)},
		},
		{uuid: "5eed0000-0000-4000-8000-000000000002", text: "Without.", daysAgo: 1},
	}

	if _, err := addSeedQuotes(context.Background(), db, quotes, today); err != nil {
		t.Fatalf("addSeedQuotes: %v", err)
	}

	var data []byte
	var contentType sql.NullString
	err := db.QueryRow(`SELECT image, image_content_type FROM quotes WHERE uuid = ?`, quotes[0].uuid).Scan(&data, &contentType)
	if err != nil {
		t.Fatalf("read image: %v", err)
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("stored image is not a PNG: %v", err)
	}
	if cfg.Width != 120 || cfg.Height != 80 {
		t.Errorf("stored size = %dx%d, want 120x80", cfg.Width, cfg.Height)
	}
	if contentType.String != "image/png" {
		t.Errorf("content type = %q, want image/png", contentType.String)
	}

	var plain []byte
	var plainType sql.NullString
	err = db.QueryRow(`SELECT image, image_content_type FROM quotes WHERE uuid = ?`, quotes[1].uuid).Scan(&plain, &plainType)
	if err != nil {
		t.Fatalf("read plain quote: %v", err)
	}
	if plain != nil || plainType.Valid {
		t.Errorf("a quote without an image has image=%v type=%v, want NULL", plain != nil, plainType)
	}
}

// Every quote that carries an image must be served it by the real read path,
// the one the API's image endpoint uses.
func TestSeedImages_AreServedByTheStore(t *testing.T) {
	path := t.TempDir() + "/images.db"
	if err := run(context.Background(), path, false, today); err != nil {
		t.Fatalf("run: %v", err)
	}
	st, err := store.Open(path)
	if err != nil {
		t.Fatalf("store.Open: %v", err)
	}
	defer st.Close()

	db, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	defer db.Close()

	withImage := 0
	for _, q := range seedQuotes {
		if q.image == nil {
			continue
		}
		withImage++
		var id int64
		if err := db.QueryRow(`SELECT id FROM quotes WHERE uuid = ?`, q.uuid).Scan(&id); err != nil {
			t.Fatalf("find %s: %v", q.uuid, err)
		}
		data, contentType, err := st.Image(context.Background(), id)
		if err != nil {
			t.Fatalf("Image(%d): %v", id, err)
		}
		if contentType != "image/png" || len(data) == 0 {
			t.Errorf("Image(%d) = %d bytes of %q, want a PNG", id, len(data), contentType)
		}
	}
	if withImage == 0 {
		t.Fatal("no sample quote has an image")
	}
}
