-- RD CONNECT MARIA DB LAB ONLY: additive adjustment approvals and attribution.
-- Requires 003_score_bulk_lab.sql and a verified backup of ratsadaa_rebuild_lab.
-- Run ONCE using phpMyAdmin in the explicit LAB schema. Never DROP/ALTER production.
USE ratsadaa_rebuild_lab;

CREATE TABLE adjustment_rules (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(40) NOT NULL UNIQUE,
 title VARCHAR(180) NOT NULL,
 points INT UNSIGNED NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX ix_adjustment_rule_active(active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE adjustment_awards (
 score_entry_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 adjustment_rule_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 FOREIGN KEY(score_entry_id) REFERENCES score_entries(id) ON DELETE RESTRICT,
 FOREIGN KEY(adjustment_rule_id) REFERENCES adjustment_rules(id) ON DELETE RESTRICT,
 INDEX ix_adjustment_award_date(school_date,adjustment_rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Policy values deliberately NOT seeded. Only school-approved adjustments
-- should be created by authorized Student Affairs/Admin accounts.
