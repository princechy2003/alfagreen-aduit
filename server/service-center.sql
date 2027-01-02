-- Additive launch migration. Existing service_jobs and service_job_parts remain authoritative.
CREATE TABLE IF NOT EXISTS service_job_details (
 job_id VARCHAR(128) PRIMARY KEY,
 machine_model VARCHAR(150) NOT NULL,
 technician_employee_id VARCHAR(128) NULL,
 received_on DATE NOT NULL,
 created_by VARCHAR(128) NOT NULL,
 FOREIGN KEY(job_id) REFERENCES service_jobs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS service_outside_parts (
 id VARCHAR(128) PRIMARY KEY,
 job_id VARCHAR(128) NOT NULL,
 part_name VARCHAR(255) NOT NULL,
 quantity INT NOT NULL,
 supplier VARCHAR(255) NULL,
 purchase_amount DECIMAL(12,2) NOT NULL,
 customer_charge DECIMAL(12,2) NOT NULL,
 reference_note VARCHAR(500) NULL,
 created_by VARCHAR(128) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 KEY ix_service_outside_job(job_id),
 FOREIGN KEY(job_id) REFERENCES service_jobs(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
