ALTER TABLE officers ADD COLUMN deleted_at TEXT;

CREATE TRIGGER protect_deleted_officer
BEFORE UPDATE OF re,name,war_name,rank,company,team,email,phone,active,role,password_hash,must_change_password,password_expires,deleted_at ON officers
WHEN OLD.deleted_at IS NOT NULL
BEGIN
  SELECT RAISE(ABORT,'officer_deleted');
END;
