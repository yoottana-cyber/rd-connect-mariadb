-- Optional one-time fallback when the school's MariaDB app user cannot CREATE TABLE.
-- Existing accounts, students, timetable, passwords, advisors and school data are untouched.
-- Run against ratsadaa_rebuild_lab (or the actual configured RD CONNECT database) only.
CREATE TABLE IF NOT EXISTS personnel_profiles (
 username VARCHAR(80) NOT NULL PRIMARY KEY,
 account_id BIGINT UNSIGNED NULL UNIQUE,
 title VARCHAR(30) NOT NULL DEFAULT '',
 firstname VARCHAR(100) NOT NULL DEFAULT '',
 lastname VARCHAR(100) NOT NULL DEFAULT '',
 source_role VARCHAR(10) NOT NULL,
 position_code VARCHAR(3) NULL,
 person_type_code VARCHAR(3) NULL,
 subject_code VARCHAR(3) NULL,
 mobile_no VARCHAR(10) NULL,
 national_id_cipher VARBINARY(96) NULL,
 national_id_hash CHAR(64) NULL UNIQUE,
 national_id_last4 CHAR(4) NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_personnel_profiles_account FOREIGN KEY (account_id)
 REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
