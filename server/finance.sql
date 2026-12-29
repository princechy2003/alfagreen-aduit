CREATE TABLE IF NOT EXISTS finance_receipts (
  number BIGINT AUTO_INCREMENT PRIMARY KEY,
  entry_id VARCHAR(128) NOT NULL UNIQUE,
  original_id VARCHAR(128) UNIQUE,
  request_id VARCHAR(128) NOT NULL UNIQUE,
  bank_ref VARCHAR(120) UNIQUE,
  checked_by VARCHAR(128),
  proof VARCHAR(255),
  checked_at VARCHAR(24)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS finance_requests (
  id VARCHAR(36) PRIMARY KEY, branch_id VARCHAR(128) NOT NULL,
  kind VARCHAR(24) NOT NULL, item VARCHAR(128) NOT NULL, amount DECIMAL(12,2) NOT NULL,
  reason TEXT, document_path VARCHAR(255), requester VARCHAR(128), requester_name VARCHAR(255),
  state VARCHAR(20), reviewer VARCHAR(128), decision TEXT, submitted CHAR(10), decided VARCHAR(24),
  INDEX (branch_id,state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS finance_days (
  branch_id VARCHAR(128) NOT NULL, workday CHAR(10) NOT NULL, opening DECIMAL(14,2) NOT NULL,
  opened_by VARCHAR(128), counted DECIMAL(14,2), deposited DECIMAL(14,2), withdrawn DECIMAL(14,2),
  expected DECIMAL(14,2), evidence TEXT, closed_by VARCHAR(128), verified_by VARCHAR(128), review TEXT,
  PRIMARY KEY (branch_id,workday)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS finance_files (
  request_id VARCHAR(36) PRIMARY KEY, attachment MEDIUMTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dealer_limits (
 dealer_id VARCHAR(36) PRIMARY KEY, ceiling DECIMAL(14,2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dealer_cases (
 unit_id VARCHAR(36) PRIMARY KEY, topic VARCHAR(20), detail VARCHAR(255), filed CHAR(10),
 state VARCHAR(20), resolution VARCHAR(255), resolved CHAR(10), snapshot TEXT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
