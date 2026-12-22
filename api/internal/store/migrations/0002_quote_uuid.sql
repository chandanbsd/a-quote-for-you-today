-- +goose Up
ALTER TABLE quotes ADD COLUMN uuid TEXT;

-- Backfill every existing row with a random RFC 4122 v4 UUID. randomblob() is
-- re-evaluated per row, so each row gets its own value.
UPDATE quotes
SET uuid = lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
           substr(lower(hex(randomblob(2))), 2) || '-' ||
           substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' ||
           lower(hex(randomblob(6)))
WHERE uuid IS NULL;

CREATE UNIQUE INDEX quotes_uuid_unique ON quotes (uuid);

-- Quotes are added by hand-run INSERTs that do not mention uuid (see
-- api/README.md), and SQLite cannot give an added column a
-- computed default, so a trigger fills it in.
-- +goose StatementBegin
CREATE TRIGGER quotes_uuid_default
AFTER INSERT ON quotes
WHEN NEW.uuid IS NULL
BEGIN
  UPDATE quotes
  SET uuid = lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
             substr(lower(hex(randomblob(2))), 2) || '-' ||
             substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' ||
             lower(hex(randomblob(6)))
  WHERE id = NEW.id;
END;
-- +goose StatementEnd

-- A quote's identity must never change: users' notes are keyed on it.
-- +goose StatementBegin
CREATE TRIGGER quotes_uuid_immutable
BEFORE UPDATE OF uuid ON quotes
WHEN OLD.uuid IS NOT NULL AND NEW.uuid IS NOT OLD.uuid
BEGIN
  SELECT RAISE(ABORT, 'quotes.uuid is immutable');
END;
-- +goose StatementEnd

-- +goose Down
DROP TRIGGER quotes_uuid_immutable;
DROP TRIGGER quotes_uuid_default;
DROP INDEX quotes_uuid_unique;
ALTER TABLE quotes DROP COLUMN uuid;
