-- RD CONNECT MariaDB Phase 2D: additive LAB-only delivery receipts, after Phase 2B/2C.
-- Apply ONLY via scripts/phase2d-migrate.cjs with backup and explicit confirmation.
-- 'accepted' means the push service accepted the request, NOT user-device delivery.
CREATE TABLE push_delivery_receipts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 outbox_id BIGINT UNSIGNED NOT NULL,
 subscription_id BIGINT UNSIGNED NOT NULL,
 state ENUM('pending','retry','accepted','invalid','failed','skipped') NOT NULL DEFAULT 'pending',
 attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
 http_status SMALLINT UNSIGNED NULL,
 error_code VARCHAR(40) NULL,
 next_attempt_at DATETIME NOT NULL,
 last_attempt_at DATETIME NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_push_receipt(outbox_id,subscription_id),
 INDEX ix_push_receipt_due(state,next_attempt_at),
 CONSTRAINT fk_push_receipt_outbox FOREIGN KEY(outbox_id) REFERENCES notification_outbox(id) ON DELETE RESTRICT,
 CONSTRAINT fk_push_receipt_subscription FOREIGN KEY(subscription_id) REFERENCES push_subscriptions(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
