CREATE TABLE export_revisions (
  period TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TRIGGER export_launch_insert AFTER INSERT ON launches
BEGIN
  INSERT INTO export_revisions(period,revision) VALUES (substr(NEW.day,1,7),1),(NEW.day,1)
  ON CONFLICT(period) DO UPDATE SET revision=revision+1;
END;

CREATE TRIGGER export_launch_update AFTER UPDATE OF day,deleted,data ON launches
WHEN OLD.day<>NEW.day OR OLD.deleted<>NEW.deleted OR OLD.data<>NEW.data
BEGIN
  INSERT INTO export_revisions(period,revision)
  SELECT period,1 FROM (
    SELECT substr(OLD.day,1,7) AS period UNION SELECT OLD.day
    UNION SELECT substr(NEW.day,1,7) UNION SELECT NEW.day
  ) WHERE 1
  ON CONFLICT(period) DO UPDATE SET revision=revision+1;
END;

CREATE TRIGGER export_launch_delete AFTER DELETE ON launches
BEGIN
  INSERT INTO export_revisions(period,revision) VALUES (substr(OLD.day,1,7),1),(OLD.day,1)
  ON CONFLICT(period) DO UPDATE SET revision=revision+1;
END;
