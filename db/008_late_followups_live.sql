-- RD Care — late attendance support followups (additive schema only).
-- Before installation, take a backup of ratsadaa_rebuild_lab.
-- The administrator can also initialize these two tables from RD Care's
-- "ติดตามนักเรียนมาสาย" screen using the explicit setup button.
-- No existing table, attendance, score, or student record is altered.
USE ratsadaa_rebuild_lab;

CREATE TABLE late_followup_cases (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 academic_year SMALLINT UNSIGNED NOT NULL,
 semester TINYINT UNSIGNED NOT NULL,
 state ENUM('open','monitoring','resolved') NOT NULL DEFAULT 'open',
 reason_category ENUM('travel','family','health','schedule','other','unknown') NOT NULL DEFAULT 'unknown',
 summary TEXT NOT NULL,
 plan TEXT NULL,
 assigned_to BIGINT UNSIGNED NULL,
 next_check_date DATE NULL,
 version INT UNSIGNED NOT NULL DEFAULT 1,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_late_followup_student FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_late_followup_assignee FOREIGN KEY(assigned_to) REFERENCES accounts(id) ON DELETE RESTRICT,
 CONSTRAINT fk_late_followup_author FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_late_followup_term(student_id,academic_year,semester),
 INDEX ix_late_followup_state(state,next_check_date),
 INDEX ix_late_followup_assignee(assigned_to,state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE late_followup_events (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 case_id BIGINT UNSIGNED NOT NULL,
 event_type ENUM('created','updated','conversation','guardian_contact','support','observation','outcome') NOT NULL,
 previous_state ENUM('open','monitoring','resolved') NULL,
 new_state ENUM('open','monitoring','resolved') NULL,
 note TEXT NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_late_followup_event_case FOREIGN KEY(case_id) REFERENCES late_followup_cases(id) ON DELETE RESTRICT,
 CONSTRAINT fk_late_followup_event_actor FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 INDEX ix_late_followup_events_case(case_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SELECT table_name,engine FROM information_schema.tables
 WHERE table_schema=DATABASE()
 AND table_name IN ('late_followup_cases','late_followup_events')
 ORDER BY table_name;
