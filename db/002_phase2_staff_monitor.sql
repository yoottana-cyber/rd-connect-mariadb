-- LAB ONLY. Additive migration after verifying exact 21-table baseline.
-- NEVER run this file directly in phpMyAdmin. Use scripts/phase2-migrate.cjs.
CREATE TABLE staff_affairs_assignments (
 account_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 assigned_by BIGINT UNSIGNED NOT NULL,
 assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_duty_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 CONSTRAINT fk_duty_actor FOREIGN KEY (assigned_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE grade_level_heads (
 grade TINYINT UNSIGNED NOT NULL PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 assigned_by BIGINT UNSIGNED NOT NULL,
 assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX ix_grade_head_account(account_id),
 CONSTRAINT chk_grade_head_range CHECK (grade BETWEEN 1 AND 6),
 CONSTRAINT fk_head_account FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 CONSTRAINT fk_head_actor FOREIGN KEY (assigned_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE attendance_reminder_runs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 classroom_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 reminder_kind ENUM('manual','automatic') NOT NULL,
 triggered_by BIGINT UNSIGNED NULL,
 recipient_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_room_day_kind(classroom_id,school_date,reminder_kind),
 INDEX ix_reminder_day(school_date,reminder_kind),
 CONSTRAINT fk_reminder_classroom FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
 CONSTRAINT fk_reminder_actor FOREIGN KEY (triggered_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE school_non_attendance_days (
 school_date DATE NOT NULL PRIMARY KEY,
 reason VARCHAR(180) NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_non_attendance_actor FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
