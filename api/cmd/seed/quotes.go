package main

import "fmt"

// seedUUID returns the fixed uuid of the n-th sample quote.
//
// The uuids are fixed, not random, so that a second run recognises quotes it
// already added and -clear removes exactly these rows. They share the prefix
// "5eed" (hex that reads "seed"), which makes a seeded row easy to spot in the
// database, and they are valid version-4 UUIDs, because the mobile app checks
// the shape before it lets you write a note on a quote.
func seedUUID(n int) string {
	return fmt.Sprintf("5eed0000-0000-4000-8000-%012d", n)
}

// The pictures. Each one is drawn at run time (see image.go); what matters here
// is the mix: portrait, landscape, a very wide panorama, and a pale one that
// shows whether light text stays readable over a light picture. They are small
// on purpose: the app scales them to the screen anyway, and a small picture
// keeps the sample database small and the tests quick.
var (
	portraitTeal    = &imageSpec{width: 450, height: 600, top: rgb(0x1f, 0x6f, 0x6b), bottom: rgb(0x07, 0x1a, 0x1c)}
	landscapeSunset = &imageSpec{width: 600, height: 400, top: rgb(0xf2, 0x8c, 0x38), bottom: rgb(0xb0, 0x2a, 0x5b)}
	squarePale      = &imageSpec{width: 500, height: 500, top: rgb(0xf4, 0xf1, 0xe8), bottom: rgb(0xd9, 0xd4, 0xc4)}
	panoramaBlue    = &imageSpec{width: 1200, height: 300, top: rgb(0x2b, 0x6c, 0xb0), bottom: rgb(0x5b, 0x3a, 0x8c)}
	portraitCrimson = &imageSpec{width: 450, height: 600, top: rgb(0x8c, 0x1c, 0x2c), bottom: rgb(0x1a, 0x06, 0x0a)}
)

// seedQuotes is the sample data: 30 quotes whose lengths and contents are
// chosen to stress the app's layouts, not to read well in order. Neighbouring
// days differ in size on purpose, so a History list never settles into a
// rhythm. Real quotes are public domain and attributed; the made-up ones are
// credited to "Seed data" or have no author.
//
// Dates count back from the day the command runs: 0 is today, 1 is yesterday,
// and so on to 28. One quote is scheduled for tomorrow (-1), which the API must
// hold back. That is 29 visible quotes, so History needs a second page.
var seedQuotes = []seedQuote{
	// Scheduled: must not appear in Today or History until its day arrives.
	{
		uuid:    seedUUID(1),
		text:    "Scheduled for tomorrow: this must not appear in Today or History until its day arrives.",
		author:  "Seed data",
		daysAgo: -1,
	},

	// Today: a medium-long quote with an author, the usual case.
	{
		uuid:    seedUUID(2),
		text:    "I went to the woods because I wished to live deliberately, to front only the essential facts of life, and see if I could not learn what it had to teach, and not, when I came to die, discover that I had not lived.",
		author:  "Henry David Thoreau",
		themes:  []string{"philosophy", "wisdom"},
		daysAgo: 0,
	},

	// Yesterday and before.
	{
		// The shortest quote, and no author.
		uuid:    seedUUID(3),
		text:    "Breathe.",
		themes:  []string{"peace"},
		daysAgo: 1,
	},
	{
		uuid:    seedUUID(4),
		image:   portraitTeal,
		text:    "The unexamined life is not worth living.",
		author:  "Socrates",
		themes:  []string{"philosophy", "wisdom"},
		daysAgo: 2,
	},
	{
		// Four lines: line breaks inside a quote.
		uuid:    seedUUID(5),
		text:    "Hope is the thing with feathers\nThat perches in the soul,\nAnd sings the tune without the words,\nAnd never stops at all,",
		author:  "Emily Dickinson",
		themes:  []string{"hope"},
		daysAgo: 3,
	},
	{
		// An accented character in the author's name.
		uuid:    seedUUID(6),
		text:    "I think, therefore I am.",
		author:  "René Descartes",
		themes:  []string{"philosophy"},
		daysAgo: 4,
	},
	{
		uuid:    seedUUID(7),
		image:   landscapeSunset,
		text:    "Two roads diverged in a wood, and I—\nI took the one less traveled by,\nAnd that has made all the difference.",
		author:  "Robert Frost",
		themes:  []string{"courage", "wisdom"},
		daysAgo: 5,
	},
	{
		// The longest quote (about 1,450 characters, three paragraphs): the
		// Today and detail screens must scroll, and a card must cut it off.
		uuid: seedUUID(8),
		text: "Four score and seven years ago our fathers brought forth on this continent, a new nation, conceived in Liberty, and dedicated to the proposition that all men are created equal.\n\n" +
			"Now we are engaged in a great civil war, testing whether that nation, or any nation so conceived and so dedicated, can long endure. We are met on a great battle-field of that war. We have come to dedicate a portion of that field, as a final resting place for those who here gave their lives that that nation might live. It is altogether fitting and proper that we should do this.\n\n" +
			"But, in a larger sense, we can not dedicate—we can not consecrate—we can not hallow—this ground. The brave men, living and dead, who struggled here, have consecrated it, far above our poor power to add or detract. The world will little note, nor long remember what we say here, but it can never forget what they did here. It is for us the living, rather, to be dedicated here to the unfinished work which they who fought here have thus far so nobly advanced. It is rather for us to be here dedicated to the great task remaining before us—that from these honored dead we take increased devotion to that cause for which they gave the last full measure of devotion—that we here highly resolve that these dead shall not have died in vain—that this nation, under God, shall have a new birth of freedom—and that government of the people, by the people, for the people, shall not perish from the earth.",
		author:  "Abraham Lincoln",
		themes:  []string{"courage", "hope"},
		daysAgo: 6,
	},
	{
		// Chinese: wide characters, and no spaces to wrap on.
		uuid:    seedUUID(9),
		text:    "千里之行，始於足下。",
		author:  "Lao Tzu",
		themes:  []string{"perseverance", "wisdom"},
		daysAgo: 7,
	},
	{
		// Five lines of verse.
		uuid:    seedUUID(10),
		text:    "To be, or not to be, that is the question:\nWhether 'tis nobler in the mind to suffer\nThe slings and arrows of outrageous fortune,\nOr to take arms against a sea of troubles,\nAnd by opposing end them.",
		author:  "William Shakespeare",
		themes:  []string{"death", "philosophy"},
		daysAgo: 8,
	},
	{
		uuid:    seedUUID(11),
		image:   squarePale,
		text:    "A foolish consistency is the hobgoblin of little minds, adored by little statesmen and philosophers and divines.",
		author:  "Ralph Waldo Emerson",
		themes:  []string{"wisdom"},
		daysAgo: 9,
	},
	{
		// French, with a ligature (œ) and accents.
		uuid:    seedUUID(12),
		text:    "Le cœur a ses raisons que la raison ne connaît point.",
		author:  "Blaise Pascal",
		themes:  []string{"love", "philosophy"},
		daysAgo: 10,
	},
	{
		// Words longer than the screen is wide, and an address with no spaces.
		uuid:    seedUUID(13),
		text:    "Long words must wrap or break, not run off the screen: supercalifragilisticexpialidocious, Donaudampfschifffahrtsgesellschaftskapitänsmütze, and https://example.com/a/very/long/address/with/no/spaces/at/all/that/keeps/on/going/and/going.",
		author:  "Seed data",
		daysAgo: 11,
	},
	{
		uuid:    seedUUID(14),
		text:    "I am large, I contain multitudes.",
		author:  "Walt Whitman",
		themes:  []string{"philosophy"},
		daysAgo: 12,
	},
	{
		// A short quote with a very long author line.
		uuid:    seedUUID(15),
		text:    "Short quote, long author.",
		author:  "Test Author With An Extremely Long Name That Should Wrap Or Truncate Gracefully, Esq., of the University of Nowhere in Particular",
		daysAgo: 13,
	},
	{
		uuid:    seedUUID(16),
		image:   panoramaBlue,
		text:    "A wide picture, a short line.",
		author:  "Seed data",
		daysAgo: 14,
	},
	{
		// About 350 characters: long enough for the pinned header's
		// three-line cut-off to matter.
		uuid:    seedUUID(17),
		text:    "Some days the quote is a sentence and some days it is a small essay. This one sits in the middle: long enough to need several lines on a phone, short enough to read without scrolling on a tablet. Where the pinned header cuts it to three lines in the notes area, the ellipsis should land cleanly and the author line should still be there beneath it.",
		author:  "Seed data",
		daysAgo: 15,
	},
	{
		// Arabic: right-to-left text.
		uuid:    seedUUID(18),
		text:    "العلم نور",
		author:  "Arabic proverb",
		themes:  []string{"wisdom"},
		daysAgo: 16,
	},
	{
		// Emoji, and no author.
		uuid:    seedUUID(19),
		text:    "Slow is smooth, and smooth is fast. 🐢💨",
		themes:  []string{"perseverance", "peace"},
		daysAgo: 17,
	},
	{
		uuid:    seedUUID(20),
		text:    "I celebrate myself, and sing myself,\nAnd what I assume you shall assume,\nFor every atom belonging to me as good belongs to you.",
		author:  "Walt Whitman",
		themes:  []string{"happiness"},
		daysAgo: 18,
	},
	{
		uuid:    seedUUID(21),
		text:    "All that glisters is not gold.",
		author:  "William Shakespeare",
		themes:  []string{"wisdom"},
		daysAgo: 19,
	},
	{
		// Characters that are special in HTML and in quotation.
		uuid:    seedUUID(22),
		text:    `<b>Bold?</b> & "double" 'single' quotes, 100% — escaping check.`,
		author:  "Seed data",
		daysAgo: 20,
	},
	{
		// About 600 characters in two paragraphs: the detail screen must scroll
		// to the end, clear of the floating button.
		uuid:  seedUUID(23),
		image: portraitCrimson,
		text: "This quote is deliberately long. It exists to find the places where a screen assumes that text is short: a hero that should scroll, a pinned header that should cut it off, a list card that should stop after a few lines, a notes editor that should keep the quote out of the way once you start writing.\n\n" +
			"If you are reading all of this on a card, the card should have cut it off by now. If you are reading it on its own screen, you should be able to scroll to the end without anything covering the last line, including the floating button in the corner, and the author should still be visible under the text, where it belongs.",
		author:  "Seed data",
		daysAgo: 21,
	},
	{
		uuid:    seedUUID(24),
		text:    "Nothing can bring you peace but yourself.",
		author:  "Ralph Waldo Emerson",
		themes:  []string{"peace", "solitude"},
		daysAgo: 22,
	},
	{
		uuid:    seedUUID(25),
		text:    "A thing of beauty is a joy for ever:\nIts loveliness increases; it will never\nPass into nothingness; but still will keep\nA bower quiet for us, and a sleep\nFull of sweet dreams, and health, and quiet breathing.",
		author:  "John Keats",
		themes:  []string{"happiness", "peace"},
		daysAgo: 23,
	},
	{
		uuid:    seedUUID(26),
		text:    "Know thyself.",
		author:  "Inscription at Delphi",
		themes:  []string{"philosophy", "wisdom"},
		daysAgo: 24,
	},
	{
		uuid:    seedUUID(27),
		text:    "A single sentence, a little longer than a short message, that should sit comfortably on one card and wrap onto two or three lines on a phone.",
		author:  "Seed data",
		daysAgo: 25,
	},
	{
		uuid:    seedUUID(28),
		text:    "The mass of men lead lives of quiet desperation.",
		author:  "Henry David Thoreau",
		themes:  []string{"grief", "philosophy"},
		daysAgo: 26,
	},
	{
		// The baseline the others are compared against.
		uuid:    seedUUID(29),
		text:    "A medium quote that wraps over a handful of lines on a phone and sits comfortably on a tablet. Nothing special happens here, which is the point: it is the baseline the others are compared against.",
		author:  "Seed data",
		daysAgo: 27,
	},
	{
		uuid:    seedUUID(30),
		text:    "To thine own self be true.",
		author:  "William Shakespeare",
		themes:  []string{"wisdom"},
		daysAgo: 28,
	},
}
