-- Tables added and removed from the staff app (D-073): when a table's card was last printed from
-- the Tables tab, so the tab can say so and warn before a new code makes that card stop working.
-- Additive: a nullable column.
ALTER TABLE tables ADD COLUMN printed_at TEXT;

UPDATE schema_meta SET data_schema_version = 11, migrated_at = datetime('now') WHERE id = 1;
