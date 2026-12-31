-- +goose Up

-- One row per quote a person wrote and sent from the app. Nothing here comes
-- from quotes.db, and nothing here is ever copied into it by this migration.
CREATE TABLE contributions (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid                TEXT UNIQUE,              -- filled by the trigger below
  text                TEXT NOT NULL,            -- the quote, in the person's own words
  meaning             TEXT,                     -- optional: what it means to them (public)
  background_idea     TEXT,                     -- optional: a theme or picture, for the owner only
  first_name          TEXT,                     -- optional: public attribution
  country             TEXT,                     -- optional: ISO 3166-1 alpha-2 code (public)
  status              TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  review_note         TEXT,                     -- the owner's own note, never public
  image               BLOB,                     -- added by the owner only, never by users
  image_content_type  TEXT,
  -- The hex SHA-256 of the delete key. The key itself is handed to the app
  -- once and never stored, so whoever reads this file cannot delete anything.
  delete_key_hash     TEXT NOT NULL UNIQUE,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  reviewed_at         TEXT,
  published_at        TEXT                      -- set on first approval; orders the feed
);

-- The Community feed asks for approved rows, newest published first, and
-- breaks ties on uuid so a page boundary never repeats or skips a row.
CREATE INDEX contributions_feed ON contributions (status, published_at DESC, uuid);

-- Same random version 4 UUID as quotes.uuid (migration 0002 of quotes.db), so
-- a row inserted by hand or by any program gets one without asking for it.
-- +goose StatementBegin
CREATE TRIGGER contributions_uuid_default
AFTER INSERT ON contributions
WHEN NEW.uuid IS NULL
BEGIN
  UPDATE contributions
  SET uuid = lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
             substr(lower(hex(randomblob(2))), 2) || '-' ||
             substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' ||
             lower(hex(randomblob(6)))
  WHERE id = NEW.id;
END;
-- +goose StatementEnd

-- The uuid is the identity the app and the reports refer to, so it must never
-- change once set.
-- +goose StatementBegin
CREATE TRIGGER contributions_uuid_immutable
BEFORE UPDATE OF uuid ON contributions
WHEN OLD.uuid IS NOT NULL AND NEW.uuid IS NOT OLD.uuid
BEGIN
  SELECT RAISE(ABORT, 'contributions.uuid is immutable');
END;
-- +goose StatementEnd

-- Themes the owner tags a contribution with: the same rule as quote_themes,
-- one lower-case word with no space around it.
CREATE TABLE contribution_themes (
  contribution_uuid TEXT NOT NULL,
  theme             TEXT NOT NULL CHECK (length(theme) > 0 AND theme = lower(theme) AND theme = trim(theme)),
  PRIMARY KEY (contribution_uuid, theme)
);

-- A user's report of a published community quote.
CREATE TABLE reports (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  contribution_uuid TEXT NOT NULL,
  reason            TEXT NOT NULL CHECK (reason IN ('offensive', 'not-original', 'other')),
  note              TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  resolved_at       TEXT
);

CREATE INDEX reports_open ON reports (resolved_at, created_at);

-- +goose Down
DROP INDEX reports_open;
DROP TABLE reports;
DROP TABLE contribution_themes;
DROP TRIGGER contributions_uuid_immutable;
DROP TRIGGER contributions_uuid_default;
DROP INDEX contributions_feed;
DROP TABLE contributions;
