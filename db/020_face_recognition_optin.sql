-- RD Care: ADDITIVE biometric descriptor store. MANUAL installation only.
-- Prerequisites: db/019_face_enrollment_optin.sql, school permission and PDPA policy.
-- No migration of previously enrolled faces happens automatically.
CREATE TABLE IF NOT EXISTS face_recognition_templates (
 student_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 descriptor_cipher MEDIUMBLOB NOT NULL,
 descriptor_nonce VARBINARY(12) NOT NULL,
 descriptor_tag VARBINARY(16) NOT NULL,
 source_sample_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 model_version VARCHAR(60) NOT NULL,
 dimensions SMALLINT UNSIGNED NOT NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_face_recognition_enrollment
  FOREIGN KEY(student_id) REFERENCES face_enrollments(student_id) ON DELETE CASCADE,
 CONSTRAINT fk_face_recognition_creator
  FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 KEY ix_face_recognition_model(model_version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
