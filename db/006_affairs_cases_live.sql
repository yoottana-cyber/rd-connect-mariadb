-- RD CONNECT — Student Affairs: one-time, additive MariaDB migration.
-- Target ONLY the existing rebuild database. Never run on rd-connect-fast or connect_lab.
-- Before running: export/backup ratsadaa_rebuild_lab in phpMyAdmin.
-- This is NOT a schema reset. No existing table is dropped or altered.
-- Execute ONCE in phpMyAdmin; failure on pre-existing names must be investigated,
-- not silently bypassed with IF NOT EXISTS.
USE ratsadaa_rebuild_lab;

CREATE TABLE affairs_cases (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 measure ENUM('reprimand','probation') NOT NULL,
 school_date DATE NOT NULL,
 details TEXT NOT NULL,
 conditions TEXT NULL,
 guardian_informed_date DATE NULL,
 guardian_ack_date DATE NULL,
 state ENUM('active','resolved','cancelled') NOT NULL DEFAULT 'active',
 resolution TEXT NULL,
 recorded_by BIGINT UNSIGNED NOT NULL,
 request_id CHAR(36) NULL,
 request_hash CHAR(64) NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_affairs_cases_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_affairs_cases_recorder FOREIGN KEY (recorded_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_affairs_case_request (recorded_by,request_id),
 INDEX ix_affairs_cases_student (student_id,school_date,id),
 INDEX ix_affairs_cases_state (state,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE affairs_case_reviews (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 case_id BIGINT UNSIGNED NOT NULL,
 previous_state ENUM('active','resolved','cancelled') NOT NULL,
 new_state ENUM('active','resolved','cancelled') NOT NULL,
 resolution TEXT NOT NULL,
 guardian_informed_date DATE NULL,
 guardian_ack_date DATE NULL,
 reviewed_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_affairs_case_reviews_case FOREIGN KEY (case_id) REFERENCES affairs_cases(id) ON DELETE RESTRICT,
 CONSTRAINT fk_affairs_case_reviews_reviewer FOREIGN KEY (reviewed_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 INDEX ix_affairs_case_reviews_history (case_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Confirm the new structure without changing any rows:
SELECT table_name,engine
FROM information_schema.tables
WHERE table_schema=DATABASE()
AND table_name IN ('affairs_cases','affairs_case_reviews')
ORDER BY table_name;
