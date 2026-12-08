ALTER TABLE officers ADD COLUMN registration_hash TEXT;
ALTER TABLE launches ADD COLUMN deleted_at TEXT;

UPDATE launches SET deleted_at=coalesce((
  SELECT occurred_at FROM audit_logs
  WHERE action='launch.delete' AND subject_id=launches.id ORDER BY id DESC LIMIT 1
),strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE deleted=1;

CREATE INDEX launches_deleted_at ON launches(deleted_at) WHERE deleted=1;

CREATE TRIGGER record_launch_deletion AFTER UPDATE OF deleted ON launches
WHEN OLD.deleted<>NEW.deleted
BEGIN
  UPDATE launches SET deleted_at=CASE WHEN NEW.deleted=1 THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE NULL END
  WHERE id=NEW.id;
END;

CREATE TRIGGER record_inserted_launch_deletion AFTER INSERT ON launches
WHEN NEW.deleted=1 AND NEW.deleted_at IS NULL
BEGIN
  UPDATE launches SET deleted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
END;
