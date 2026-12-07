CREATE TABLE sessions (token TEXT PRIMARY KEY, role TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE launches (id TEXT PRIMARY KEY, day TEXT NOT NULL, re TEXT NOT NULL, public_key TEXT UNIQUE, data TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX launches_day ON launches(day);
