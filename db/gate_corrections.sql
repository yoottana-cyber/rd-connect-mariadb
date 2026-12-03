CREATE TABLE IF NOT EXISTS gate_corrections (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 school_date DATE NOT NULL, original_id BIGINT UNSIGNED NOT NULL, corrected_id BIGINT UNSIGNED NOT NULL,
 arrived_time TIME NOT NULL, original_actor BIGINT UNSIGNED NOT NULL, reason VARCHAR(300) NOT NULL,
 reported_by BIGINT UNSIGNED NOT NULL, reported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 decision ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
 reviewed_by BIGINT UNSIGNED NULL, reviewed_at TIMESTAMP NULL,
 INDEX queue (decision,id), INDEX source_entry (school_date,original_id)
) ENGINE=InnoDB;
