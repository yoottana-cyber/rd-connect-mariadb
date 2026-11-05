-- RD CONNECT: additive immutable semester snapshots for the existing original UI.
-- Run ONCE in phpMyAdmin after exporting/backing up ratsadaa_rebuild_lab.
-- Only the rebuild database; never run on rd-connect-fast or ratsadaa_connect_lab.
-- Do not change the original 001_schema.sql checksum or drop/alter school data.
USE ratsadaa_rebuild_lab;

CREATE TABLE term_snapshots (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 academic_year SMALLINT UNSIGNED NOT NULL,
 semester TINYINT UNSIGNED NOT NULL,
 source_date DATE NOT NULL,
 captured_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 captured_by BIGINT UNSIGNED NOT NULL,
 captured_name VARCHAR(180) NOT NULL,
 rooms_json LONGTEXT NOT NULL,
 students_json LONGTEXT NOT NULL,
 lessons_json LONGTEXT NOT NULL,
 content_sha256 CHAR(64) NOT NULL,
 CONSTRAINT fk_term_snapshot_admin FOREIGN KEY (captured_by)
   REFERENCES accounts(id) ON DELETE RESTRICT,
 CONSTRAINT ck_term_snapshot_semester CHECK (semester IN (1,2)),
 CONSTRAINT ck_term_snapshot_rooms_json CHECK (JSON_VALID(rooms_json)),
 CONSTRAINT ck_term_snapshot_students_json CHECK (JSON_VALID(students_json)),
 CONSTRAINT ck_term_snapshot_lessons_json CHECK (JSON_VALID(lessons_json)),
 UNIQUE KEY uq_term_snapshot_year_semester (academic_year,semester),
 INDEX ix_term_snapshot_date (source_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Read-only confirmation (does not capture student records):
SELECT TABLE_NAME, ENGINE
FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='term_snapshots';

SELECT COLUMN_NAME
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='term_snapshots'
  AND INDEX_NAME='uq_term_snapshot_year_semester'
ORDER BY SEQ_IN_INDEX;
