-- +goose Up

-- Quotes were added by hand with published_on written the way people say it,
-- "19th September 2028", instead of YYYY-MM-DD. SQLite keeps any text in a TEXT
-- column, and the API serves a quote only when published_on is a real
-- YYYY-MM-DD date, so those rows were hidden. This rewrites the ones that can
-- be read with certainty: a day, an ordinal ending (st, nd, rd or th), an
-- English month name and a four-digit year.
--
-- It never fails on data it does not understand (a failed migration means the
-- API does not start). A row is left exactly as it is when
--   - the text has another shape, or an unknown month name;
--   - the date does not exist (30th February);
--   - another row already holds that date (the unique index allows one quote
--     per day), which keeps the row that was there first; or
--   - an earlier row among the readable ones gets the same date.
-- Run  SELECT id, published_on FROM quotes WHERE date(published_on) IS NOT published_on;
-- after the deploy to list the rows that are still hidden.
--
-- The column is read in four pieces:  19th September 2028
--   day    = the characters before the first space, minus the 2-letter ending
--   month  = the text between the first space and the last, lower-cased
--   year   = the last four characters

CREATE TEMP TABLE readable_dates AS
SELECT id,
       printf('%04d-%02d-%02d',
              CAST(substr(published_on, -4) AS INTEGER),
              CASE lower(substr(published_on, instr(published_on, ' ') + 1,
                               length(published_on) - instr(published_on, ' ') - 5))
                WHEN 'january' THEN 1   WHEN 'february' THEN 2   WHEN 'march' THEN 3
                WHEN 'april' THEN 4     WHEN 'may' THEN 5        WHEN 'june' THEN 6
                WHEN 'july' THEN 7      WHEN 'august' THEN 8     WHEN 'september' THEN 9
                WHEN 'october' THEN 10  WHEN 'november' THEN 11  WHEN 'december' THEN 12
              END,
              CAST(substr(published_on, 1, instr(published_on, ' ') - 3) AS INTEGER)) AS iso
FROM quotes
WHERE lower(published_on) GLOB '[0-9]*[a-z][a-z] [a-z]* [0-9][0-9][0-9][0-9]'
  AND date(published_on) IS NOT published_on;

UPDATE quotes
SET published_on = (SELECT iso FROM readable_dates WHERE readable_dates.id = quotes.id)
WHERE id IN (
  SELECT r.id
  FROM readable_dates r
  WHERE date(r.iso) = r.iso
    AND NOT EXISTS (SELECT 1 FROM quotes q WHERE q.published_on = r.iso)
    AND r.id = (SELECT MIN(r2.id) FROM readable_dates r2 WHERE r2.iso = r.iso)
);

DROP TABLE readable_dates;

-- +goose Down
-- The original text is not kept, so there is no way back from here: restore the
-- backup taken before this version was deployed. This statement fails on
-- purpose, so a stray `goose down` stops here instead of marking the migration
-- undone while the data stays converted.
DROP TABLE this_migration_cannot_be_reversed_restore_the_backup;
