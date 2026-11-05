-- RD CONNECT / original one-to-one student messages
-- One-time additive migration for ratsadaa_rebuild_lab ONLY.
-- Export/backup the school rebuild database before executing in phpMyAdmin.
-- Does not alter student attendance, scores, existing timetable or other tables.
USE ratsadaa_rebuild_lab;

CREATE TABLE student_messages (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 recipient_account_id BIGINT UNSIGNED NOT NULL,
 sender_id BIGINT UNSIGNED NOT NULL,
 request_id CHAR(36) NOT NULL,
 subject VARCHAR(80) NOT NULL,
 body TEXT NOT NULL,
 read_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_student_messages_student FOREIGN KEY (student_id)
  REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_student_messages_recipient FOREIGN KEY (recipient_account_id)
  REFERENCES accounts(id) ON DELETE RESTRICT,
 CONSTRAINT fk_student_messages_sender FOREIGN KEY (sender_id)
  REFERENCES accounts(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_student_message_sender_request (sender_id,request_id),
 INDEX ix_student_message_inbox (recipient_account_id,id),
 INDEX ix_student_message_sent (sender_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Read-only verification:
SELECT TABLE_NAME,ENGINE FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='student_messages';
