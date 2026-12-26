-- One row per egg cooked.
CREATE TABLE eggs (
  id         TEXT PRIMARY KEY,
  day        TEXT NOT NULL,             -- the owner's own date, YYYY-MM-DD
  photo      TEXT,                      -- R2 object key. NULL: logged without a photo.
  read_state TEXT NOT NULL DEFAULT 'none', -- none (no photo), pending, ok, failed, or no-egg
  reading    TEXT,                      -- JSON, see cleanReading in src/vision.js. NULL: not read.
  style      TEXT NOT NULL DEFAULT '',  -- one of STYLES in src/vision.js. Empty: not known yet.
  quality    INTEGER,                   -- 1 (disaster) to 5 (perfect). NULL: not known yet.
  mood       INTEGER,                   -- 1 to 5. NULL: not rated.
  energy     INTEGER,                   -- 1 to 5. NULL: not rated.
  notes      TEXT NOT NULL DEFAULT '',
  oracle     TEXT,                      -- JSON, see src/oracle.js. NULL: not asked.
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX eggs_day ON eggs(day, created_at);
