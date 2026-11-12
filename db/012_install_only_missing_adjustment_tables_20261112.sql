-- RD Care: install ONLY missing adjustment tables (2026-11-12).
-- TARGET: ratsadaa_rebuild_lab. Verified backup is required before running.
-- Additive. Never delete, update, drop, or rewrite historical student scores.
-- Matches definitions in db/004_adjustment_lab.sql.
USE ratsadaa_rebuild_lab;

-- Preflight: score_entries must be InnoDB and its id must be BIGINT UNSIGNED.
SELECT DATABASE() AS selected_schema;
SELECT TABLE_NAME, ENGINE
 FROM information_schema.TABLES
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
 ('score_entries','adjustment_rules','adjustment_awards')
 ORDER BY TABLE_NAME;
SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE
 FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='score_entries' AND COLUMN_NAME='id';

-- 1/2: school adjustment criteria; empty until a school staff member creates a rule.
CREATE TABLE IF NOT EXISTS adjustment_rules (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(40) NOT NULL UNIQUE,
 title VARCHAR(180) NOT NULL,
 points INT UNSIGNED NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX ix_adjustment_rule_active(active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2/2: attribution of existing score entries; no scores are inserted by this migration.
CREATE TABLE IF NOT EXISTS adjustment_awards (
 score_entry_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 adjustment_rule_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 FOREIGN KEY(score_entry_id) REFERENCES score_entries(id) ON DELETE RESTRICT,
 FOREIGN KEY(adjustment_rule_id) REFERENCES adjustment_rules(id) ON DELETE RESTRICT,
 INDEX ix_adjustment_award_date(school_date,adjustment_rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Postcheck: expect exactly two adjustment tables of engine InnoDB.
SELECT TABLE_NAME,ENGINE
 FROM information_schema.TABLES
 WHERE TABLE_SCHEMA=DATABASE()
 AND TABLE_NAME IN ('adjustment_rules','adjustment_awards')
 ORDER BY TABLE_NAME;
-- Postcheck: expect 2 foreign keys: to score_entries and adjustment_rules.
SELECT TABLE_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME
 FROM information_schema.KEY_COLUMN_USAGE
 WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='adjustment_awards'
 AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY COLUMN_NAME;

-- Stop on an error, especially MySQL errno 150. Do not turn off foreign-key checks.
-- Existing, malformed tables are NOT corrected by CREATE TABLE IF NOT EXISTS.
