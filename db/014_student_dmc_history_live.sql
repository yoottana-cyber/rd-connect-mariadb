-- RD Care student DMC history (run once only if the Admin install button has no CREATE privilege).
-- Use the currently configured RD Care MariaDB schema. Never run on the old RD CONNECT database.
-- Only joins existing students by students.student_no, never creates/changes student records.
-- National ID is not stored in this feature.
CREATE TABLE student_dmc_history (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,
 academic_year SMALLINT UNSIGNED NOT NULL,
 semester TINYINT UNSIGNED NOT NULL,
 profile_json LONGTEXT NOT NULL,
 national_id_enc VARCHAR(255) NULL,
 created_by BIGINT UNSIGNED NULL,
 updated_by BIGINT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_dmc_student_term(student_id,academic_year,semester),
 INDEX ix_dmc_year_term(academic_year,semester),
 CONSTRAINT fk_dmc_student FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_dmc_creator FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE SET NULL,
 CONSTRAINT fk_dmc_editor FOREIGN KEY(updated_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
