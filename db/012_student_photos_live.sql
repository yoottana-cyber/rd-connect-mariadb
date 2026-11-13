-- RD Care: additive student portraits storage (MariaDB 10.4+).
-- Run once in the existing RD Care database using phpMyAdmin. No existing rows are altered.
CREATE TABLE IF NOT EXISTS student_photos (
 student_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 mime_type VARCHAR(32) NOT NULL DEFAULT 'image/jpeg',
 photo MEDIUMBLOB NOT NULL,
 byte_size INT UNSIGNED NOT NULL,
 sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 updated_by BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_student_photos_student FOREIGN KEY(student_id)
  REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_student_photos_editor FOREIGN KEY(updated_by)
  REFERENCES accounts(id) ON DELETE RESTRICT,
 KEY ix_student_photos_updated(updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
