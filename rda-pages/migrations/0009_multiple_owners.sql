ALTER TABLE officers ADD COLUMN is_primary_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_primary_owner IN (0, 1));

UPDATE officers SET is_primary_owner=1 WHERE is_owner=1;

DROP INDEX officers_one_owner;
CREATE UNIQUE INDEX officers_one_primary_owner ON officers(is_primary_owner) WHERE is_primary_owner=1;

DROP TRIGGER protect_rda_owner;
CREATE TRIGGER protect_rda_owner
BEFORE UPDATE OF re,active,role,deleted_at,is_owner,is_primary_owner ON officers
WHEN (OLD.is_primary_owner=1 AND (NEW.is_primary_owner<>1 OR NEW.is_owner<>1))
  OR (NEW.is_owner=1 AND (NEW.active<>1 OR NEW.role<>'Administrador' OR NEW.deleted_at IS NOT NULL))
  OR (OLD.is_owner=1 AND NEW.re<>OLD.re)
BEGIN
  SELECT RAISE(ABORT,'protected_owner');
END;
