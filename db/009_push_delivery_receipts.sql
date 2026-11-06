-- RD CONNECT: existing-school Push receipts inventory (read-only).
-- IMPORTANT: ratsadaa_rebuild_lab already contains this table, with historical
-- provider receipts. DO NOT CREATE, DROP, REPLACE, TRUNCATE or ALTER it.
-- The actual existing layout uses:
--   UNIQUE uq_push_receipt(outbox_id,subscription_id)
--   attempts, http_status, error_code, next_attempt_at, last_attempt_at
--   state ENUM including pending, retry, accepted, invalid, failed.
-- PR #43's proposed recipient_id/provider_status/reason_code table was NOT
-- installed; the running DB is authoritative. The code must adapt to it.
-- This file contains ONLY read-only inspection statements.

SELECT DATABASE() AS current_database;

SHOW FULL COLUMNS FROM push_delivery_receipts;
SHOW INDEX FROM push_delivery_receipts;

SELECT
  k.COLUMN_NAME AS local_column,
  k.REFERENCED_TABLE_NAME AS referenced_table,
  k.REFERENCED_COLUMN_NAME AS referenced_column
FROM information_schema.KEY_COLUMN_USAGE AS k
WHERE k.TABLE_SCHEMA=DATABASE()
  AND k.TABLE_NAME='push_delivery_receipts'
  AND k.REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY k.COLUMN_NAME;

SELECT state, COUNT(*) AS total
FROM push_delivery_receipts
GROUP BY state;

SELECT event_key,state,COUNT(*) AS total
FROM notification_outbox
GROUP BY event_key,state
ORDER BY event_key,state;

-- Policy: never automatically replay old queued or retry records.
-- A separate, explicit RD_PUSH_CUTOVER_AFTER_UTC is required by the
-- opted-in live dispatcher. Before activating any cron, check existing jobs.
