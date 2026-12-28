-- Apply after warehouse.sql and imports.sql. Schedule the enum change during maintenance.
ALTER TABLE vehicles MODIFY status ENUM('available','reserved','sold','returned','in_transit','dealer_stock') NOT NULL DEFAULT 'available';
CREATE TABLE IF NOT EXISTS dealers (
 id VARCHAR(36) PRIMARY KEY, company VARCHAR(150) NOT NULL, location VARCHAR(150) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(100) NOT NULL,
 active TINYINT NOT NULL DEFAULT 1, session_version INT NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS dealer_units (
 id VARCHAR(36) PRIMARY KEY, dealer_id VARCHAR(36) NOT NULL, vehicle_id VARCHAR(128) NOT NULL UNIQUE,
 terms VARCHAR(16) NOT NULL, price DECIMAL(12,2) NOT NULL, due_on DATE,
 dispatched DATE NOT NULL, received DATE, wholesale_on DATE, sold_on DATE,
 retail_price DECIMAL(12,2), retail_invoice VARCHAR(80),
 UNIQUE KEY dealer_invoice(dealer_id,retail_invoice),
 FOREIGN KEY (dealer_id) REFERENCES dealers(id),
 FOREIGN KEY (vehicle_id) REFERENCES vehicles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS dealer_payments (
 id VARCHAR(36) PRIMARY KEY, unit_id VARCHAR(36) NOT NULL, amount DECIMAL(12,2) NOT NULL,
 receipt VARCHAR(80) NOT NULL UNIQUE, paid_on DATE NOT NULL, recorded_by VARCHAR(128) NOT NULL,
 FOREIGN KEY (unit_id) REFERENCES dealer_units(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
