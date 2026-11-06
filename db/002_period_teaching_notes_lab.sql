-- RD CONNECT MariaDB REBUILD LAB additive extension ONLY.
-- Apply ONCE in phpMyAdmin after verifying database is ratsadaa_rebuild_lab
-- and taking a verified backup. Do NOT execute against rd-connect-fast or production.
-- Non-destructive: adds one table; does not change 001_schema.sql or its checksum.
-- Always select the intended LAB schema, even if phpMyAdmin opens a different one.
USE ratsadaa_rebuild_lab;
CREATE TABLE period_teaching_notes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 timetable_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 note_text TEXT NOT NULL,
 updated_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_period_note(timetable_id,school_date),
 FOREIGN KEY(timetable_id) REFERENCES timetables(id) ON DELETE RESTRICT,
 FOREIGN KEY(updated_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 INDEX ix_period_note_updated(updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A verification-only query (run after CREATE TABLE succeeds):
-- SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES
-- WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='period_teaching_notes';
