ALTER TABLE officers ADD COLUMN recovery_email TEXT;
CREATE UNIQUE INDEX officer_recovery_email ON officers(recovery_email) WHERE recovery_email IS NOT NULL;

CREATE TABLE password_recovery (
  officer_id TEXT PRIMARY KEY REFERENCES officers(id),
  code_hash TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TRIGGER clear_recovery_address AFTER UPDATE OF email,re ON officers
WHEN NEW.email<>OLD.email OR NEW.re<>OLD.re
BEGIN
  UPDATE officers SET recovery_email=NULL WHERE id=NEW.id;
END;

CREATE TRIGGER clear_recovery_code AFTER UPDATE OF email,re,active,password_hash,recovery_email ON officers
WHEN NEW.email<>OLD.email OR NEW.re<>OLD.re OR NEW.active<>OLD.active
  OR NEW.password_hash<>OLD.password_hash OR NEW.recovery_email IS NOT OLD.recovery_email
BEGIN
  DELETE FROM password_recovery WHERE officer_id=NEW.id;
END;
