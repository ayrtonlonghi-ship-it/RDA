CREATE TABLE archive_runs (
  month TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  revision INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE archive_rows (
  token TEXT NOT NULL REFERENCES archive_runs(token) ON DELETE CASCADE,
  day TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (token, day, id)
) WITHOUT ROWID;
