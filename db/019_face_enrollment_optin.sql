-- Manual migration. Sensitive student biometrics; obtain written authorization first.
CREATE TABLE IF NOT EXISTS face_enrollments (
 student_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 sample_cipher MEDIUMBLOB NULL, sample_nonce VARBINARY(12) NULL,
 sample_tag VARBINARY(16) NULL, sample_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 consent_reference VARCHAR(100) NOT NULL, consent_date DATE NOT NULL, expires_on DATE NOT NULL,
 policy_version VARCHAR(32) NOT NULL DEFAULT 'face-enrollment-v1',
 status VARCHAR(24) NOT NULL DEFAULT 'pending_review',
 created_by BIGINT UNSIGNED NOT NULL, updated_by BIGINT UNSIGNED NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 revoked_at TIMESTAMP NULL DEFAULT NULL,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 FOREIGN KEY(updated_by) REFERENCES accounts(id) ON DELETE RESTRICT,
 KEY ix_face_enroll_expiry(expires_on,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS face_enrollment_audit (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 student_id BIGINT UNSIGNED NOT NULL,actor_id BIGINT UNSIGNED NOT NULL,
 event_name VARCHAR(30) NOT NULL,created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(student_id) REFERENCES students(id) ON DELETE RESTRICT,
 FOREIGN KEY(actor_id) REFERENCES accounts(id) ON DELETE RESTRICT,
 KEY ix_face_enroll_audit_student(student_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
