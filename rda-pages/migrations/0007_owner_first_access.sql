ALTER TABLE officers ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1));
ALTER TABLE officers ADD COLUMN initial_re_password INTEGER NOT NULL DEFAULT 0 CHECK (initial_re_password IN (0, 1));

CREATE UNIQUE INDEX officers_one_owner ON officers(is_owner) WHERE is_owner=1;

CREATE TRIGGER protect_rda_owner
BEFORE UPDATE OF re,active,role,deleted_at,is_owner ON officers
WHEN OLD.is_owner=1 AND (NEW.re<>OLD.re OR NEW.active<>1 OR NEW.role<>'Administrador'
  OR NEW.deleted_at IS NOT NULL OR NEW.is_owner<>1)
BEGIN
  SELECT RAISE(ABORT,'protected_owner');
END;
