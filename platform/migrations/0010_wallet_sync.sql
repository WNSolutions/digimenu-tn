-- Google Wallet loyalty cards (issue #43, ADR-0013 §6): what the saved wallet card last showed
-- (its stamps and state, as JSON), so a change Google did not receive is sent again on the next
-- stamp or when the customer opens the card. Additive: a nullable column.
ALTER TABLE loyalty_cards ADD COLUMN google_synced TEXT;

UPDATE schema_meta SET data_schema_version = 10, migrated_at = datetime('now') WHERE id = 1;
