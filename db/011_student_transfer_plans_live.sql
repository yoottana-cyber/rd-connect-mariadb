-- RD CONNECT — Student transfer plans for the original Admin student editor.
-- Optional manual fallback when the MariaDB application account has no CREATE privilege.
-- No existing student, attendance, score, or enrollment rows are changed by this DDL.
-- Run once against the Rebuild MariaDB database only; do not use on original school database.
CREATE TABLE IF NOT EXISTS student_transfer_plans (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  student_id BIGINT UNSIGNED NOT NULL,
  school_year SMALLINT UNSIGNED NOT NULL,
  term TINYINT UNSIGNED NOT NULL,
  from_classroom_id BIGINT UNSIGNED NOT NULL,
  to_classroom_id BIGINT UNSIGNED NOT NULL,
  state ENUM('planned','applied','cancelled') NOT NULL DEFAULT 'planned',
  created_by BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  applied_by BIGINT UNSIGNED NULL,
  applied_at DATETIME NULL,
  effective_date DATE NULL,
  applied_roll_no SMALLINT UNSIGNED NULL,
  KEY ix_transfer_student (student_id,state,id),
  KEY ix_transfer_destination (to_classroom_id),
  CONSTRAINT fk_transfer_student FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE RESTRICT,
  CONSTRAINT fk_transfer_from FOREIGN KEY (from_classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
  CONSTRAINT fk_transfer_to FOREIGN KEY (to_classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
  CONSTRAINT fk_transfer_created_by FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE RESTRICT,
  CONSTRAINT fk_transfer_applied_by FOREIGN KEY (applied_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
