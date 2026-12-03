-- Service ratings (D-073): once an order is served, the customer may rate the service, 1 to 5
-- stars with an optional comment, once per order. The manager reads them in the staff app.
-- A comment is the customer's own words: exported with their record, emptied when they are
-- erased (customer-erase.js). Test orders' ratings are marked as tests.
CREATE TABLE ratings (
  order_id TEXT PRIMARY KEY REFERENCES orders (id),
  cafe_id TEXT NOT NULL REFERENCES cafes (id),
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  is_test INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX ratings_cafe ON ratings (cafe_id, created_at);

UPDATE schema_meta SET data_schema_version = 13, migrated_at = datetime('now') WHERE id = 1;
