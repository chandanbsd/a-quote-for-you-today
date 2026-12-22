package main

import (
	"bytes"
	"image/color"
	"regexp"
	"strings"
	"testing"
	"unicode"
	"unicode/utf8"
)

// uuidV4 is the shape the mobile app insists on before it lets you write a
// note on a quote.
var uuidV4 = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

func TestSeedQuotes_UUIDsAreUniqueValidV4WithTheSeedPrefix(t *testing.T) {
	seen := map[string]bool{}
	for _, q := range seedQuotes {
		if !uuidV4.MatchString(q.uuid) {
			t.Errorf("uuid %q is not a valid version-4 UUID", q.uuid)
		}
		if !strings.HasPrefix(q.uuid, "5eed") {
			t.Errorf("uuid %q does not start with the seed prefix 5eed", q.uuid)
		}
		if seen[q.uuid] {
			t.Errorf("uuid %q is used twice", q.uuid)
		}
		seen[q.uuid] = true
	}
}

func TestSeedQuotes_EachQuoteHasItsOwnDay(t *testing.T) {
	seen := map[int]bool{}
	for _, q := range seedQuotes {
		if seen[q.daysAgo] {
			t.Errorf("daysAgo %d is used twice, but the database allows one quote per date", q.daysAgo)
		}
		seen[q.daysAgo] = true
	}
}

func TestSeedQuotes_HaveTodayAScheduledQuoteAndMoreThanOnePageOfHistory(t *testing.T) {
	// The API returns 20 quotes per History page by default, so paging only
	// gets exercised when more than 20 quotes are visible.
	const defaultPageSize = 20

	hasToday, hasScheduled, visible := false, false, 0
	for _, q := range seedQuotes {
		switch {
		case q.daysAgo == 0:
			hasToday = true
			visible++
		case q.daysAgo < 0:
			hasScheduled = true
		default:
			visible++
		}
	}

	if !hasToday {
		t.Error("no quote is published today, so the Today screen would show an older one")
	}
	if !hasScheduled {
		t.Error("no quote is scheduled for the future, so the held-back case is not covered")
	}
	if visible <= defaultPageSize {
		t.Errorf("only %d quotes are visible; need more than %d to exercise paging", visible, defaultPageSize)
	}
}

// Each row names a kind of quote that has caused, or could cause, a layout
// problem, and checks that the sample data contains at least one.
func TestSeedQuotes_CoverTheShapesWorthTesting(t *testing.T) {
	shapes := []struct {
		name string
		has  func(q seedQuote) bool
	}{
		{"a very short quote", func(q seedQuote) bool { return utf8.RuneCountInString(q.text) < 15 }},
		{"a very long quote", func(q seedQuote) bool { return utf8.RuneCountInString(q.text) > 1000 }},
		{"a quote over several lines", func(q seedQuote) bool { return strings.Contains(q.text, "\n") }},
		{"a quote with no author", func(q seedQuote) bool { return q.author == "" }},
		{"a very long author name", func(q seedQuote) bool { return utf8.RuneCountInString(q.author) > 60 }},
		{"text that is not ASCII", func(q seedQuote) bool {
			return strings.IndexFunc(q.text, func(r rune) bool { return r > unicode.MaxASCII }) >= 0
		}},
		{"one very long word", func(q seedQuote) bool { return longestWord(q.text) > 30 }},
		{"markup and quotation marks", func(q seedQuote) bool { return strings.ContainsAny(q.text, "<>&\"'") }},
	}

	for _, shape := range shapes {
		found := false
		for _, q := range seedQuotes {
			if shape.has(q) {
				found = true
				break
			}
		}
		if !found {
			t.Errorf("the sample data lacks %s", shape.name)
		}
	}
}

func TestSeedQuotes_TextIsNeverBlankOrPadded(t *testing.T) {
	for _, q := range seedQuotes {
		if strings.TrimSpace(q.text) == "" {
			t.Errorf("%s: text is blank", q.uuid)
		}
		if q.text != strings.TrimSpace(q.text) {
			t.Errorf("%s: text has leading or trailing whitespace", q.uuid)
		}
		if q.author != strings.TrimSpace(q.author) {
			t.Errorf("%s: author has leading or trailing whitespace", q.uuid)
		}
	}
}

// longestWord returns the length, in characters, of the longest run of
// characters without whitespace.
func longestWord(s string) int {
	longest := 0
	for _, word := range strings.Fields(s) {
		if n := utf8.RuneCountInString(word); n > longest {
			longest = n
		}
	}
	return longest
}

func TestSeedQuotes_ImagesCoverEachShapeAndStayLight(t *testing.T) {
	var portrait, landscape, panorama, pale int
	for _, q := range seedQuotes {
		if q.image == nil {
			continue
		}
		w, h := q.image.width, q.image.height
		switch {
		case w >= 3*h:
			panorama++
		case w > h:
			landscape++
		case h > w:
			portrait++
		}
		// A pale picture tests whether light text over it stays readable.
		if brightness(q.image.top) > 200 && brightness(q.image.bottom) > 180 {
			pale++
		}

		data, err := renderImage(*q.image)
		if err != nil {
			t.Fatalf("%s: renderImage: %v", q.uuid, err)
		}
		if len(data) > 200_000 {
			t.Errorf("%s: image is %d bytes; keep each under 200 KB so the dev database stays small", q.uuid, len(data))
		}
		if !bytes.HasPrefix(data, []byte("\x89PNG")) {
			t.Errorf("%s: image is not a PNG", q.uuid)
		}
	}

	for name, n := range map[string]int{"portrait": portrait, "landscape": landscape, "panorama": panorama, "pale": pale} {
		if n == 0 {
			t.Errorf("no %s image in the sample data", name)
		}
	}
}

// brightness is a rough 0 to 255 lightness of a colour.
func brightness(c color.RGBA) int {
	return (int(c.R) + int(c.G) + int(c.B)) / 3
}
