-- RD Care DMC v2: append-only import audit + safe restoration. MariaDB/InnoDB.
-- Back up the database first. Existing student_dmc_history data remains untouched.
-- Run ONLY on the currently configured RD Care database, once.
CREATE TABLE student_dmc_import_runs (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 academic_year SMALLINT UNSIGNED NOT NULL,
 semester TINYINT UNSIGNED NOT NULL,
 source_name VARCHAR(180) NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 started_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 completed_at TIMESTAMP NULL DEFAULT NULL,
 UNIQUE KEY uq_dmc_run_id(id),
 INDEX ix_dmc_runs_term(academic_year,semester,started_at),
 CONSTRAINT fk_dmc_run_actor FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE student_dmc_revisions (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 run_id BIGINT UNSIGNED NULL,
 student_id BIGINT UNSIGNED NOT NULL,
 academic_year SMALLINT UNSIGNED NOT NULL,
 semester TINYINT UNSIGNED NOT NULL,
 action ENUM('insert','update','restore') NOT NULL,
 before_profile_json LONGTEXT NULL,
 after_profile_json LONGTEXT NULL,
 before_national_id_enc VARCHAR(255) NULL,
 after_national_id_enc VARCHAR(255) NULL,
 changed_fields_json VARCHAR(2000) NOT NULL,
 reason VARCHAR(300) NULL,
 actor_id BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_dmc_run_student(run_id,student_id),
 INDEX ix_dmc_revision_student(student_id,academic_year,semester,id),
 INDEX ix_dmc_revision_run(run_id),
 CONSTRAINT fk_dmc_rev_run FOREIGN KEY(run_id) REFERENCES student_dmc_import_runs(id) ON DELETE RESTRICT,
 CONSTRAINT fk_dmc_rev_student FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 CONSTRAINT fk_dmc_rev_actor FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
