-- New, isolated private HR ledger. No existing employee amounts are converted into historical payments.
CREATE TABLE IF NOT EXISTS staff_salary_terms (
 employee_id VARCHAR(128) NOT NULL, effective_month CHAR(7) NOT NULL,
 amount DECIMAL(12,2) NOT NULL, created_by VARCHAR(128) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(employee_id,effective_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS staff_salary_periods (
 id VARCHAR(36) PRIMARY KEY, employee_id VARCHAR(128) NOT NULL, salary_month CHAR(7) NOT NULL,
 due DECIMAL(12,2) NOT NULL, created_by VARCHAR(128) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_salary_period(employee_id,salary_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS staff_salary_payments (
 id VARCHAR(36) PRIMARY KEY, period_id VARCHAR(36) NOT NULL, employee_id VARCHAR(128) NOT NULL,
 amount DECIMAL(12,2) NOT NULL, paid_on CHAR(10) NOT NULL, method VARCHAR(16) NOT NULL,
 reference VARCHAR(100) NOT NULL, request_key CHAR(36) NOT NULL, created_by VARCHAR(128) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_salary_request(request_key),
 UNIQUE KEY uq_salary_reference(employee_id,reference), KEY ix_salary_period(period_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS erp_v2_sessions (
 id CHAR(36) PRIMARY KEY, user_id VARCHAR(128) NOT NULL, expires_at BIGINT NOT NULL,
 KEY ix_session_user(user_id), KEY ix_session_expiry(expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS staff_activation (
 user_id VARCHAR(128) PRIMARY KEY, employee_id VARCHAR(128) NOT NULL UNIQUE,
 code_hash CHAR(64) NOT NULL, expires_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Private rollback snapshot for direct-login migration; never exposed through generic CRUD.
CREATE TABLE IF NOT EXISTS staff_login_migration_backup (
 user_id VARCHAR(128) PRIMARY KEY, employee_id VARCHAR(128) NOT NULL,
 prior_password_hash VARCHAR(255) NOT NULL, prior_code_hash CHAR(64) NOT NULL,
 prior_expires_at BIGINT NOT NULL, migrated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- Supplemental operational roles; user_profiles.role_id remains the primary role.
CREATE TABLE IF NOT EXISTS erp_profile_roles (
 profile_id VARCHAR(128) NOT NULL, role_id VARCHAR(128) NOT NULL,
 PRIMARY KEY(profile_id,role_id), KEY ix_profile_roles_role(role_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
