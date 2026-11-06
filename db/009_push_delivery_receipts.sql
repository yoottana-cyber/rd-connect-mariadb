-- RD CONNECT: additive provider-response receipts for real MariaDB Push delivery.
-- Backup ratsadaa_rebuild_lab and execute ONCE in that database using phpMyAdmin.
-- Provider accepted is NOT proof of presentation on a student's mobile device.
USE ratsadaa_rebuild_lab;

CREATE TABLE push_delivery_receipts (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 outbox_id BIGINT UNSIGNED NOT NULL,
 subscription_id BIGINT UNSIGNED NOT NULL,
 recipient_id BIGINT UNSIGNED NOT NULL,
 state ENUM('pending','accepted','rejected','expired','error','skipped') NOT NULL DEFAULT 'pending',
 provider_status SMALLINT UNSIGNED NULL,
 reason_code VARCHAR(70) NOT NULL DEFAULT 'pending',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_push_receipt_outbox FOREIGN KEY (outbox_id)
  REFERENCES notification_outbox(id) ON DELETE RESTRICT,
 UNIQUE KEY uq_push_receipt_outbox_device (outbox_id,subscription_id),
 INDEX ix_push_receipt_account_time (recipient_id,updated_at),
 INDEX ix_push_receipt_state_time (state,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Read-only confirmation:
SHOW CREATE TABLE push_delivery_receipts;
