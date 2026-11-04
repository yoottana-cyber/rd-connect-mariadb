-- Additive optional LAB-only score management extension.
-- Read-only inspection and verified backup are required BEFORE running this once.
-- All three tables MUST be created together. No DROP, TRUNCATE, ALTER, or data deletion.
USE ratsadaa_rebuild_lab;
CREATE TABLE merit_rules (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(40) NOT NULL UNIQUE,
 title VARCHAR(180) NOT NULL,
 points INT UNSIGNED NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX ix_merit_rules_active(active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE score_bulk_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT UNSIGNED NOT NULL,
 request_id CHAR(36) NOT NULL,
 payload_sha256 CHAR(64) NOT NULL,
 result_json TEXT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_score_bulk_actor_request(actor_id,request_id),
 FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 INDEX ix_score_bulk_created(created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE merit_awards (
 score_entry_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 merit_rule_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 FOREIGN KEY(score_entry_id) REFERENCES score_entries(id) ON DELETE RESTRICT,
 FOREIGN KEY(merit_rule_id) REFERENCES merit_rules(id) ON DELETE RESTRICT,
 INDEX ix_merit_award_date(school_date,merit_rule_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Admin-configured school-approved merit rules are deliberately NOT seeded.
-- Add the actual school merit criteria in a separate authorized step.
