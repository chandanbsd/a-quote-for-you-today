-- +goose Up
CREATE TABLE quotes (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  text                TEXT NOT NULL,
  author              TEXT,
  image               BLOB,
  image_content_type  TEXT,
  published_on        TEXT,
  is_active           INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX quotes_published_on_unique
  ON quotes (published_on)
  WHERE published_on IS NOT NULL;

-- +goose Down
DROP TABLE quotes;
