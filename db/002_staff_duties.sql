-- RD CONNECT MariaDB Phase 2B candidate: LAB-only, NOT YET APPROVED FOR EXECUTION.
-- The current 21-table verifier MUST be extended and an explicit guarded migration
-- MUST be provided/tested before this SQL is applied to any database.
-- Never execute this file directly in phpMyAdmin on an existing school database.
CREATE TABLE staff_affairs_assignments (
 account_id BIGINT UNSIGNED PRIMARY KEY,
 assigned_by BIGINT UNSIGNED NOT NULL,
 assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(assigned_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE grade_level_heads (
 grade TINYINT UNSIGNED PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 assigned_by BIGINT UNSIGNED NOT NULL,
 assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX ix_grade_level_head_account(account_id),
 CONSTRAINT ck_grade_level_head CHECK (grade BETWEEN 1 AND 6),
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(assigned_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
