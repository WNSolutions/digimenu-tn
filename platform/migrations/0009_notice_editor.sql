-- Privacy notice editor (issue #19, US-43, ADR-0010 §6): Admin publishes each version from the
-- staff app. Who published it, and whether it adds a new use or recipient of customer data (then
-- customers who agreed to offers under an earlier version must be asked again before that use).
-- Additive: a nullable and a defaulted column.
ALTER TABLE privacy_notice_versions ADD COLUMN published_by TEXT;
ALTER TABLE privacy_notice_versions ADD COLUMN new_purpose INTEGER NOT NULL DEFAULT 0;

UPDATE schema_meta SET data_schema_version = 9, migrated_at = datetime('now') WHERE id = 1;
