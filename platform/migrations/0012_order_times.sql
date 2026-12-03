-- Live waiting screen and late-order reminders (D-073): when staff said an order would be ready
-- (picked when accepting it, or moved later), and when it was marked ready. The customer sees
-- the time; staff are reminded 5 minutes after it. Additive: nullable columns.
ALTER TABLE orders ADD COLUMN ready_by TEXT;
ALTER TABLE orders ADD COLUMN ready_at TEXT;

UPDATE schema_meta SET data_schema_version = 12, migrated_at = datetime('now') WHERE id = 1;
