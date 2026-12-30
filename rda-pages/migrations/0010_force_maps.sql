CREATE TABLE IF NOT EXISTS force_maps (
  company TEXT NOT NULL,
  day TEXT NOT NULL,
  version INTEGER NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(company,day)
) WITHOUT ROWID;
