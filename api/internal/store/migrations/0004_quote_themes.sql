-- +goose Up

-- Themes are words the owner tags a quote with by hand, such as "hope" or
-- "philosophy". The app reads them to find quotes for a request like "show me
-- happy quotes". See api/README.md for how to tag a quote.
--
-- A tag is keyed on the quote's uuid, which is its identity (migration 0002),
-- and not on the integer id, which can be reused after a restore. There is no
-- foreign key on purpose: the store never turns foreign keys on, so one would
-- not be enforced. A tag whose quote is gone is never read, because the store
-- only looks tags up for quotes it is returning.
--
-- A theme is one lower-case word with no space around it, so "Hope" and "hope"
-- cannot both exist as two themes. (SQLite's lower() folds ASCII only.)
CREATE TABLE quote_themes (
  quote_uuid TEXT NOT NULL,
  theme      TEXT NOT NULL CHECK (length(theme) > 0 AND theme = lower(theme) AND theme = trim(theme)),
  PRIMARY KEY (quote_uuid, theme)
);

-- +goose Down

-- The tags are typed by hand and cannot be rebuilt, so there is no way back from
-- here: restore the backup taken before this version was deployed. This
-- statement fails on purpose, so a stray `goose down` stops here instead of
-- dropping the owner's tags.
DROP TABLE this_migration_cannot_be_reversed_restore_the_backup;
