ALTER TABLE sessions RENAME TO legacy_sessions;

CREATE TABLE officers (
  id TEXT PRIMARY KEY NOT NULL,
  re TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  war_name TEXT NOT NULL DEFAULT '',
  rank TEXT NOT NULL DEFAULT '',
  company TEXT NOT NULL,
  team TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('Administrador', 'Policial')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 1 CHECK (must_change_password IN (0, 1)),
  password_expires INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_access TEXT
);
CREATE INDEX officers_filters ON officers(company, team, name);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  officer_id TEXT NOT NULL REFERENCES officers(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX sessions_officer ON sessions(officer_id, revoked_at);
CREATE INDEX sessions_expiry ON sessions(expires_at);

CREATE TABLE audit_logs (
  id INTEGER PRIMARY KEY,
  occurred_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  actor_id TEXT REFERENCES officers(id),
  action TEXT NOT NULL,
  subject_id TEXT
);
CREATE INDEX audit_actor ON audit_logs(actor_id, id);

CREATE TABLE rate_limits (
  scope TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (scope, fingerprint)
) WITHOUT ROWID;
CREATE INDEX rate_limits_expiry ON rate_limits(window_start);

CREATE TRIGGER protect_last_admin BEFORE UPDATE OF active,role ON officers
WHEN OLD.active=1 AND OLD.role='Administrador'
  AND (NEW.active<>1 OR NEW.role<>'Administrador')
  AND NOT EXISTS (SELECT 1 FROM officers WHERE id<>OLD.id AND active=1 AND role='Administrador')
BEGIN
  SELECT RAISE(ABORT, 'last_admin');
END;

ALTER TABLE launches ADD COLUMN officer_id TEXT REFERENCES officers(id);
ALTER TABLE launches ADD COLUMN updated_by TEXT REFERENCES officers(id);
ALTER TABLE launches ADD COLUMN updated_at TEXT;
ALTER TABLE launches ADD COLUMN correction_hash TEXT;
ALTER TABLE launches ADD COLUMN correction_expires INTEGER;
ALTER TABLE launches ADD COLUMN request_key TEXT;
ALTER TABLE launches ADD COLUMN company TEXT GENERATED ALWAYS AS (coalesce(nullif(json_extract(data,'$.company'),''),'2ª Cia')) VIRTUAL;
ALTER TABLE launches ADD COLUMN team TEXT GENERATED ALWAYS AS (json_extract(data,'$.team')) VIRTUAL;
ALTER TABLE launches ADD COLUMN operation TEXT GENERATED ALWAYS AS (json_extract(data,'$.operation')) VIRTUAL;
ALTER TABLE launches ADD COLUMN effective_operation TEXT GENERATED ALWAYS AS (
  CASE WHEN operation='RDA' AND lower(team) LIKE 'dejem%' THEN 'DEJEM'
       WHEN operation='RDA' AND lower(team) LIKE 'delegada%' THEN 'DELEGADA'
       ELSE operation END
) VIRTUAL;
ALTER TABLE launches ADD COLUMN search_text TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX launches_request ON launches(officer_id, request_key) WHERE request_key IS NOT NULL;
CREATE INDEX launches_date_id ON launches(day DESC, id DESC);
CREATE INDEX launches_active_date ON launches(deleted, day DESC, id DESC);
CREATE INDEX launches_company_date ON launches(company, deleted, day DESC, id DESC);
CREATE INDEX launches_officer_date ON launches(officer_id, day DESC, id DESC);
CREATE INDEX launches_re_date ON launches(re, day DESC, id DESC);

CREATE TRIGGER audit_launch_insert AFTER INSERT ON launches
BEGIN
  INSERT INTO audit_logs(actor_id, action, subject_id) VALUES (NEW.updated_by, 'launch.create', NEW.id);
END;
CREATE TRIGGER audit_launch_update AFTER UPDATE OF deleted,data ON launches
WHEN OLD.deleted<>NEW.deleted OR OLD.data<>NEW.data
BEGIN
  INSERT INTO audit_logs(actor_id, action, subject_id)
  VALUES (NEW.updated_by,
    CASE WHEN NEW.deleted>OLD.deleted THEN 'launch.delete'
         WHEN NEW.deleted<OLD.deleted THEN 'launch.restore'
         ELSE 'launch.update' END,
    NEW.id);
END;
