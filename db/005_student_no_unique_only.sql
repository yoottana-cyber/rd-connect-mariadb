-- RD CONNECT • one-time MariaDB migration for existing rebuild database.
-- Student identity: students.student_no remains UNIQUE.
-- Room roll numbers are display/ordering data and may repeat.
-- This migration deletes NO students, history, guardians or attendance.
-- db/001_schema.sql MUST remain unchanged to preserve schema_sha256 bootstrap.

USE `ratsadaa_rebuild_lab`;

-- The two indexes should exist on the existing schema before this statement:
--   students.student_no                 UNIQUE (preserved)
--   students.uq_student_live_room_roll  UNIQUE (removed)
-- Other indexes, including ix_student_room, remain intact.
ALTER TABLE students DROP INDEX IF EXISTS uq_student_live_room_roll;

-- Confirm student_no still has a unique index (NON_UNIQUE = 0)
-- and the room/roll unique index is gone.
SELECT INDEX_NAME, NON_UNIQUE,
       GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS indexed_columns
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'students'
GROUP BY INDEX_NAME, NON_UNIQUE
ORDER BY INDEX_NAME;
