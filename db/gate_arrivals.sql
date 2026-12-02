CREATE TABLE IF NOT EXISTS gate_arrivals (
 school_date DATE NOT NULL,
 student_id BIGINT UNSIGNED NOT NULL,
 arrived_time TIME NOT NULL,
 recorded_by BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY (school_date,student_id),
 FOREIGN KEY (student_id) REFERENCES students(id),
 FOREIGN KEY (recorded_by) REFERENCES accounts(id)
) ENGINE=InnoDB;
