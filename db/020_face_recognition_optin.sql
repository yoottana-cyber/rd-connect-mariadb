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
 recognition_consent_reference VARCHAR(100) NOT NULL,
 recognition_consent_date DATE NOT NULL,
 recognition_expires_on DATE NOT NULL,
 consent_policy_version VARCHAR(32) NOT NULL DEFAULT 'face-recognition-v1',
 created_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_face_recognition_enrollment
  FOREIGN KEY(student_id) REFERENCES face_enrollments(student_id) ON DELETE CASCADE,
 CONSTRAINT fk_face_recognition_creator
  FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 KEY ix_face_recognition_model(model_version),
 KEY ix_face_recognition_consent_expiry(recognition_expires_on)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Remove descriptors immediately if a pupil's approved source image changes,
-- a registration becomes pending again, consent is revoked, or it expires.
-- This is necessary even when recognition is temporarily disabled in Node.js.
-- Requires the MariaDB TRIGGER privilege. Migration is not automatic.
CREATE TRIGGER tr_rd_face_recognition_clear
AFTER UPDATE ON face_enrollments FOR EACH ROW
DELETE FROM face_recognition_templates
 WHERE student_id=NEW.student_id
   AND (NEW.status<>'approved' OR NOT(NEW.sample_sha256 <=> OLD.sample_sha256));
