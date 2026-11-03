-- RD CONNECT REBUILD: clean-room MariaDB schema, empty database only.
-- Compatible with MariaDB >= 10.4. Default UTF8MB4; application uses Asia/Bangkok.
CREATE TABLE accounts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 username VARCHAR(80) NOT NULL UNIQUE,
 password_salt CHAR(32) NOT NULL,
 password_hash CHAR(128) NOT NULL,
 display_name VARCHAR(180) NOT NULL,
 role ENUM('admin','teacher','affairs','student','guardian') NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX ix_role_active(role,active)
) ENGINE=InnoDB;
CREATE TABLE classrooms (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 grade SMALLINT UNSIGNED NOT NULL,
 room SMALLINT UNSIGNED NOT NULL,
 label VARCHAR(120) NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 UNIQUE KEY uq_classroom(grade,room)
) ENGINE=InnoDB;
CREATE TABLE classroom_advisors (
 classroom_id BIGINT UNSIGNED NOT NULL,
 teacher_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(classroom_id,teacher_id),
 FOREIGN KEY(classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
 FOREIGN KEY(teacher_id) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE students (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_no VARCHAR(32) NOT NULL UNIQUE,
 full_name VARCHAR(180) NOT NULL,
 classroom_id BIGINT UNSIGNED NOT NULL,
 roll_no SMALLINT UNSIGNED NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_student_live_room_roll(classroom_id,roll_no,active),
 INDEX ix_student_room(classroom_id,active,roll_no)
) ENGINE=InnoDB;
CREATE TABLE student_account_links (
 account_id BIGINT UNSIGNED PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL UNIQUE,
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE guardian_student_links (
 guardian_id BIGINT UNSIGNED NOT NULL,
 student_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(guardian_id,student_id),
 FOREIGN KEY(guardian_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE student_enrollments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 classroom_id BIGINT UNSIGNED NOT NULL,
 start_date DATE NOT NULL,
 end_date DATE NULL,
 roll_no SMALLINT UNSIGNED NOT NULL,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
 INDEX ix_enrollment_student_dates(student_id,start_date,end_date),
 INDEX ix_enrollment_room_dates(classroom_id,start_date,end_date)
) ENGINE=InnoDB;
CREATE TABLE sessions (
 token_hash CHAR(64) PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 csrf_hash CHAR(64) NOT NULL,
 expires_at DATETIME NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE,
 INDEX ix_session_account(account_id,expires_at)
) ENGINE=InnoDB;
CREATE TABLE login_attempts (
 username VARCHAR(80) PRIMARY KEY,
 failures SMALLINT UNSIGNED NOT NULL DEFAULT 0,
 locked_until DATETIME NULL
) ENGINE=InnoDB;
CREATE TABLE timetables (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 teacher_id BIGINT UNSIGNED NOT NULL,
 classroom_id BIGINT UNSIGNED NOT NULL,
 day_of_week TINYINT UNSIGNED NOT NULL,
 period_start TINYINT UNSIGNED NOT NULL,
 period_end TINYINT UNSIGNED NOT NULL,
 subject_code VARCHAR(40) NOT NULL,
 subject VARCHAR(140) NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 archived_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(teacher_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(classroom_id) REFERENCES classrooms(id) ON DELETE RESTRICT,
 INDEX ix_timetable_teacher_day(teacher_id,day_of_week,active),
 INDEX ix_timetable_room_day(classroom_id,day_of_week,active)
) ENGINE=InnoDB;
CREATE TABLE daily_attendance (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 status ENUM('present','absent','leave','late') NOT NULL,
 recorded_by BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_daily(student_id,school_date),
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(recorded_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 INDEX ix_daily_date(school_date,status)
) ENGINE=InnoDB;
CREATE TABLE period_attendance (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 timetable_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 status ENUM('present','absent','leave') NOT NULL,
 recorded_by BIGINT UNSIGNED NOT NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_period(student_id,timetable_id,school_date),
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(timetable_id) REFERENCES timetables(id) ON DELETE RESTRICT,
 FOREIGN KEY(recorded_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE conduct_rules (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 code VARCHAR(40) NOT NULL UNIQUE,
 title VARCHAR(180) NOT NULL,
 category ENUM('minor','moderate','serious','very_serious') NOT NULL,
 points INT UNSIGNED NOT NULL DEFAULT 0,
 warnings_free TINYINT UNSIGNED NOT NULL DEFAULT 0,
 active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;
CREATE TABLE behavior_incidents (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 rule_id BIGINT UNSIGNED NULL,
 recorded_by BIGINT UNSIGNED NOT NULL,
 reason VARCHAR(255) NOT NULL,
 school_date DATE NOT NULL,
 warning_number INT UNSIGNED NOT NULL DEFAULT 0,
 points_applied INT UNSIGNED NOT NULL DEFAULT 0,
 source ENUM('manual','truancy') NOT NULL DEFAULT 'manual',
 timetable_id BIGINT UNSIGNED NULL,
 is_void TINYINT(1) NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(rule_id) REFERENCES conduct_rules(id) ON DELETE RESTRICT,
 FOREIGN KEY(recorded_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(timetable_id) REFERENCES timetables(id) ON DELETE RESTRICT,
 INDEX ix_behavior_student(student_id,created_at),
 INDEX ix_behavior_rule(student_id,rule_id,is_void),
 UNIQUE KEY uq_truancy_once(student_id,timetable_id,school_date,source)
) ENGINE=InnoDB;
CREATE TABLE score_entries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 score_type ENUM('conduct','merit','adjustment') NOT NULL,
 points INT UNSIGNED NOT NULL,
 reason VARCHAR(255) NOT NULL,
 incident_id BIGINT UNSIGNED NULL,
 is_void TINYINT(1) NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(incident_id) REFERENCES behavior_incidents(id) ON DELETE RESTRICT,
 INDEX ix_score_student_type(student_id,score_type,is_void)
) ENGINE=InnoDB;
CREATE TABLE late_records (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 school_date DATE NOT NULL,
 arrived_at DATETIME NOT NULL,
 state ENUM('approved','cancelled') NOT NULL DEFAULT 'approved',
 UNIQUE KEY uq_late_student_date(student_id,school_date),
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE notification_preferences (
 account_id BIGINT UNSIGNED NOT NULL,
 event_key VARCHAR(70) NOT NULL,
 enabled TINYINT(1) NOT NULL DEFAULT 1,
 PRIMARY KEY(account_id,event_key),
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE push_subscriptions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 account_id BIGINT UNSIGNED NOT NULL,
 endpoint_hash CHAR(64) NOT NULL UNIQUE,
 endpoint TEXT NOT NULL,
 p256dh VARCHAR(256) NOT NULL,
 auth VARCHAR(256) NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE,
 INDEX ix_push_user(account_id,active)
) ENGINE=InnoDB;
CREATE TABLE notification_outbox (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 recipient_id BIGINT UNSIGNED NOT NULL,
 event_key VARCHAR(70) NOT NULL,
 title VARCHAR(140) NOT NULL,
 body VARCHAR(255) NOT NULL,
 url VARCHAR(255) NOT NULL DEFAULT '/',
 state ENUM('queued','processing','sent','failed') NOT NULL DEFAULT 'queued',
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(recipient_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 INDEX ix_outbox_state(state,created_at)
) ENGINE=InnoDB;
CREATE TABLE audit_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 actor_id BIGINT UNSIGNED NULL,
 action VARCHAR(80) NOT NULL,
 entity_type VARCHAR(80) NOT NULL,
 entity_id VARCHAR(80) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE SET NULL,
 INDEX ix_audit_date(created_at)
) ENGINE=InnoDB;
CREATE TABLE app_settings (
 setting_key VARCHAR(80) PRIMARY KEY,
 setting_value VARCHAR(400) NOT NULL
) ENGINE=InnoDB;
