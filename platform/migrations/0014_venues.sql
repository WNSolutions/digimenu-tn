-- The Admin's businesses area (D-073): venues set up from the staff app. Their logo and cover
-- photo are kept here (small images, checked on upload), as a venue made in the app has no
-- folder in the deploy repository; nothing paid is needed (no other storage). A new venue is
-- private until Admin makes it public, with the venue's written OK recorded (D-069): its menu
-- opens only through its table links. Additive: a table and nullable or defaulted columns.
CREATE TABLE media (
  cafe_id TEXT NOT NULL REFERENCES cafes (id),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  bytes BLOB NOT NULL,
  size INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (cafe_id, name)
);

ALTER TABLE cafes ADD COLUMN private INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cafes ADD COLUMN written_ok_at TEXT;

UPDATE schema_meta SET data_schema_version = 14, migrated_at = datetime('now') WHERE id = 1;
