ALTER TABLE officers ADD COLUMN phone TEXT NOT NULL DEFAULT '';

CREATE TABLE launch_reviews (
  launch_id TEXT PRIMARY KEY REFERENCES launches(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  manual_open INTEGER NOT NULL DEFAULT 0 CHECK(manual_open IN (0,1)),
  resolved_version INTEGER,
  updated_by TEXT NOT NULL REFERENCES officers(id),
  updated_at TEXT NOT NULL
) WITHOUT ROWID;
