-- MariaDB / MySQL schema for Alfa Green EV Showroom ERP
-- Rebuilt to match the fields and tables the frontend (js/*.js) actually uses.
-- Run: mysql -u root -p < server/schema.sql

SET NAMES utf8mb4;

-- Drop the existing database and create a fresh one
DROP DATABASE IF EXISTS jagannat_alfagreen_erp;

CREATE DATABASE jagannat_alfagreen_erp
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE jagannat_alfagreen_erp;

SET FOREIGN_KEY_CHECKS = 1;

-- -----------------------------------------------------
-- Core access tables
-- -----------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(128) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(255),
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_login TIMESTAMP NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS roles (
  id VARCHAR(128) PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS branches (
  id VARCHAR(128) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  code VARCHAR(50),
  address TEXT,
  manager_name VARCHAR(255),
  phone VARCHAR(100),
  email VARCHAR(255),
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS employees (
  id VARCHAR(128) PRIMARY KEY,
  employee_code VARCHAR(50) UNIQUE,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(100),
  email VARCHAR(255),
  address TEXT,
  citizenship_number VARCHAR(100),
  pan_number VARCHAR(100),
  department VARCHAR(100),
  designation VARCHAR(100),
  joining_date DATE,
  date_of_birth DATE,
  branch_id VARCHAR(128),
  salary DECIMAL(12,2) DEFAULT 0,
  status ENUM('active','inactive','resigned') NOT NULL DEFAULT 'active',
  notes TEXT,
  photo_url VARCHAR(500),
  deleted_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_employees_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id VARCHAR(128) PRIMARY KEY,
  `key` VARCHAR(100) NOT NULL UNIQUE,
  `label` VARCHAR(255) NOT NULL,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  id VARCHAR(128) PRIMARY KEY,
  role_id VARCHAR(128) NOT NULL,
  permission_id VARCHAR(128) NOT NULL,
  allow TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_role_permission (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_profiles (
  id VARCHAR(128) PRIMARY KEY,
  auth_user_id VARCHAR(128) UNIQUE,
  email VARCHAR(255),
  full_name VARCHAR(255),
  role_id VARCHAR(128),
  branch_id VARCHAR(128),
  employee_id VARCHAR(128),
  status ENUM('active','suspended') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_up_user FOREIGN KEY (auth_user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_up_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL,
  CONSTRAINT fk_up_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_up_employee FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Business tables
-- -----------------------------------------------------

CREATE TABLE IF NOT EXISTS expense_categories (
  id VARCHAR(128) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS suppliers (
  id VARCHAR(128) PRIMARY KEY,
  company_name VARCHAR(255) NOT NULL,
  contact_person VARCHAR(255),
  phone VARCHAR(100),
  email VARCHAR(255),
  address TEXT,
  pan_number VARCHAR(100),
  bank_details TEXT,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  notes TEXT,
  deleted_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customers (
  id VARCHAR(128) PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  phone VARCHAR(100),
  email VARCHAR(255),
  source ENUM('walk_in','referral','social_media','dealer_network','advertisement','online','other') NOT NULL DEFAULT 'walk_in',
  branch_id VARCHAR(128),
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_customers_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vehicles (
  id VARCHAR(128) PRIMARY KEY,
  chassis_number VARCHAR(100) NOT NULL UNIQUE,
  motor_number VARCHAR(100),
  registration_number VARCHAR(100),
  model VARCHAR(100) NOT NULL,
  variant VARCHAR(100),
  color VARCHAR(50),
  battery_capacity VARCHAR(50),
  motor_power VARCHAR(50),
  manufacture_year INT,
  purchase_price DECIMAL(12,2) DEFAULT 0,
  selling_price DECIMAL(12,2) DEFAULT 0,
  branch_id VARCHAR(128),
  branch_name VARCHAR(255),
  status ENUM('available','reserved','sold','returned','in_transit') NOT NULL DEFAULT 'available',
  reserved_for_customer_id VARCHAR(128),
  reserved_until DATE,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_vehicles_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_vehicles_reserved_customer FOREIGN KEY (reserved_for_customer_id) REFERENCES customers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inquiries (
  id VARCHAR(128) PRIMARY KEY,
  customer_id VARCHAR(128),
  interested_vehicle_id VARCHAR(128),
  interested_model VARCHAR(255),
  status ENUM('open','converted','closed') NOT NULL DEFAULT 'open',
  classification ENUM('hot','warm','cold') NOT NULL DEFAULT 'warm',
  follow_up_date DATE,
  follow_up_done TINYINT(1) NOT NULL DEFAULT 0,
  followup_count INT DEFAULT 0,
  handled_by VARCHAR(255),
  notes TEXT,
  branch_id VARCHAR(128),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inquiries_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_inquiries_vehicle FOREIGN KEY (interested_vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
  CONSTRAINT fk_inquiries_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sales (
  id VARCHAR(128) PRIMARY KEY,
  invoice_number VARCHAR(50) UNIQUE,
  vehicle_id VARCHAR(128) NOT NULL,
  customer_id VARCHAR(128) NOT NULL,
  inquiry_id VARCHAR(128),
  sale_price DECIMAL(12,2) NOT NULL,
  payment_method ENUM('cash','bank_transfer','emi','cheque','other') NOT NULL DEFAULT 'cash',
  salesperson VARCHAR(255),
  branch_id VARCHAR(128),
  created_by VARCHAR(128),
  sale_date DATE NOT NULL,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sales_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT,
  CONSTRAINT fk_sales_inquiry FOREIGN KEY (inquiry_id) REFERENCES inquiries(id) ON DELETE SET NULL,
  CONSTRAINT fk_sales_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sales_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rc_records (
  id VARCHAR(128) PRIMARY KEY,
  sale_id VARCHAR(128) NOT NULL,
  customer_id VARCHAR(128),
  vehicle_id VARCHAR(128),
  registration_number VARCHAR(100),
  bluebook_number VARCHAR(100),
  pass_type ENUM('required','completed','not_required') NOT NULL DEFAULT 'required',
  rc_status ENUM('pending','completed') NOT NULL DEFAULT 'pending',
  rc_fee DECIMAL(12,2),
  transferred_to_name VARCHAR(255),
  tax_paid_until DATE,
  insurance_expiry DATE,
  completed_date DATE,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_rc_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  CONSTRAINT fk_rc_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_rc_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payments (
  id VARCHAR(128) PRIMARY KEY,
  sale_id VARCHAR(128) NOT NULL,
  customer_id VARCHAR(128),
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  remaining_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status ENUM('paid','advance','remaining','cancelled') NOT NULL DEFAULT 'remaining',
  payment_date DATE,
  payment_mode ENUM('cash','bank','bank_transfer','finance','online','emi','cheque','other') DEFAULT 'cash',
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_sale FOREIGN KEY (sale_id) REFERENCES sales(id) ON DELETE CASCADE,
  CONSTRAINT fk_payments_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_history (
  id VARCHAR(128) PRIMARY KEY,
  payment_id VARCHAR(128) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  payment_type ENUM('cash','bank','bank_transfer','finance','online','emi','cheque','other') NOT NULL DEFAULT 'cash',
  payment_date DATE NOT NULL,
  notes TEXT,
  created_by VARCHAR(128),
  created_by_name VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ph_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchases (
  id VARCHAR(128) PRIMARY KEY,
  purchase_number VARCHAR(50) UNIQUE,
  supplier_id VARCHAR(128),
  purchase_date DATE NOT NULL,
  transport_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  other_charges DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  approval_status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  approved_by VARCHAR(128),
  approved_at TIMESTAMP NULL,
  branch_id VARCHAR(128),
  created_by VARCHAR(128),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_purchases_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
  CONSTRAINT fk_purchases_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_purchases_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS purchase_items (
  id VARCHAR(128) PRIMARY KEY,
  purchase_id VARCHAR(128) NOT NULL,
  chassis_number VARCHAR(100),
  model VARCHAR(100),
  variant VARCHAR(100),
  color VARCHAR(50),
  quantity INT NOT NULL DEFAULT 1,
  unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  total DECIMAL(12,2) AS (quantity * unit_price) STORED,
  CONSTRAINT fk_pi_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expenses (
  id VARCHAR(128) PRIMARY KEY,
  expense_date DATE NOT NULL,
  category_id VARCHAR(128),
  description TEXT,
  amount DECIMAL(12,2) NOT NULL,
  receipt_url VARCHAR(500),
  branch_id VARCHAR(128),
  created_by VARCHAR(128),
  created_by_name VARCHAR(255),
  deleted_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_expenses_category FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE SET NULL,
  CONSTRAINT fk_expenses_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_logs (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128),
  user_email VARCHAR(255),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50) NOT NULL,
  entity_id VARCHAR(128),
  description TEXT,
  ip_address VARCHAR(45),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_al_action (action),
  INDEX idx_al_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  `key` VARCHAR(100) NOT NULL UNIQUE,
  value TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128),
  title VARCHAR(255) NOT NULL,
  message TEXT,
  type VARCHAR(100),
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  link_panel VARCHAR(100),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id VARCHAR(128) PRIMARY KEY,
  user_id VARCHAR(128),
  endpoint TEXT NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  user_agent VARCHAR(500),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_endpoint (endpoint(255)),
  CONSTRAINT fk_push_sub_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS customer_documents (
  id VARCHAR(128) PRIMARY KEY,
  customer_id VARCHAR(128) NOT NULL,
  doc_type VARCHAR(100),
  file_url VARCHAR(500),
  file_name VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cd_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS spare_parts (
  id VARCHAR(128) PRIMARY KEY,
  part_name VARCHAR(255) NOT NULL,
  part_number VARCHAR(100),
  barcode VARCHAR(100),
  category VARCHAR(100),
  supplier_id VARCHAR(128),
  unit_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  selling_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  quantity_in_stock INT NOT NULL DEFAULT 0,
  min_stock_level INT NOT NULL DEFAULT 3,
  branch_id VARCHAR(128),
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  notes TEXT,
  deleted_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_spare_parts_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
  CONSTRAINT fk_spare_parts_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS spare_part_transactions (
  id VARCHAR(128) PRIMARY KEY,
  spare_part_id VARCHAR(128) NOT NULL,
  type ENUM('purchase','sale','adjustment','service_use') NOT NULL DEFAULT 'adjustment',
  quantity_change INT NOT NULL,
  unit_price DECIMAL(12,2) DEFAULT 0,
  reference_note TEXT,
  performed_by VARCHAR(128),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_spt_part FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_jobs (
  id VARCHAR(128) PRIMARY KEY,
  job_number VARCHAR(50) UNIQUE,
  vehicle_id VARCHAR(128),
  vehicle_number_text VARCHAR(100),
  customer_id VARCHAR(128),
  problem_description TEXT,
  technician VARCHAR(255),
  labor_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  parts_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  total_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  warranty_covered TINYINT(1) NOT NULL DEFAULT 0,
  warranty_notes TEXT,
  branch_id VARCHAR(128),
  status ENUM('open','in_progress','waiting_parts','completed','cancelled') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_sj_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL,
  CONSTRAINT fk_sj_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  CONSTRAINT fk_sj_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_job_parts (
  id VARCHAR(128) PRIMARY KEY,
  job_id VARCHAR(128) NOT NULL,
  spare_part_id VARCHAR(128) NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  unit_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_sjp_job FOREIGN KEY (job_id) REFERENCES service_jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_sjp_part FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inventory_transfers (
  id VARCHAR(128) PRIMARY KEY,
  vehicle_id VARCHAR(128) NOT NULL,
  from_branch_id VARCHAR(128) NOT NULL,
  to_branch_id VARCHAR(128) NOT NULL,
  status ENUM('pending','approved','in_transit','received','rejected','cancelled') NOT NULL DEFAULT 'pending',
  requested_by_name VARCHAR(255),
  requested_date DATE NOT NULL,
  received_date DATE,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_it_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
  CONSTRAINT fk_it_from FOREIGN KEY (from_branch_id) REFERENCES branches(id) ON DELETE RESTRICT,
  CONSTRAINT fk_it_to FOREIGN KEY (to_branch_id) REFERENCES branches(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS chart_of_accounts (
  id VARCHAR(128) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  type ENUM('asset','liability','equity','income','expense') NOT NULL DEFAULT 'expense',
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS journal_entries (
  id VARCHAR(128) PRIMARY KEY,
  entry_number VARCHAR(50) UNIQUE,
  entry_date DATE NOT NULL,
  description VARCHAR(255),
  source_type ENUM('sale','payment','expense','purchase','service','journal') NOT NULL DEFAULT 'journal',
  source_id VARCHAR(128),
  branch_id VARCHAR(128),
  posted_by VARCHAR(128),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_je_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_je_posted_by FOREIGN KEY (posted_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS journal_entry_lines (
  id VARCHAR(128) PRIMARY KEY,
  entry_id VARCHAR(128) NOT NULL,
  account_id VARCHAR(128) NOT NULL,
  debit DECIMAL(15,2) NOT NULL DEFAULT 0,
  credit DECIMAL(15,2) NOT NULL DEFAULT 0,
  description TEXT,
  CONSTRAINT fk_jel_entry FOREIGN KEY (entry_id) REFERENCES journal_entries(id) ON DELETE CASCADE,
  CONSTRAINT fk_jel_account FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS accounting_closings (
  id VARCHAR(128) PRIMARY KEY,
  period_type ENUM('daily','monthly') NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_income DECIMAL(15,2) DEFAULT 0,
  total_expense DECIMAL(15,2) DEFAULT 0,
  net_profit DECIMAL(15,2) DEFAULT 0,
  cash_balance DECIMAL(15,2) DEFAULT 0,
  bank_balance DECIMAL(15,2) DEFAULT 0,
  branch_id VARCHAR(128),
  closed_by VARCHAR(128),
  closed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ac_branch FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipts (
  id VARCHAR(128) PRIMARY KEY,
  payment_id VARCHAR(128) NOT NULL,
  receipt_path VARCHAR(255) NOT NULL,
  uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_receipts_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS backup_history (
  id VARCHAR(128) PRIMARY KEY,
  table_count INT DEFAULT 0,
  row_count INT DEFAULT 0,
  notes TEXT,
  taken_by VARCHAR(128),
  taken_by_name VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doc_counters (
  name VARCHAR(50) PRIMARY KEY,
  value INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------
-- Seed data
-- -----------------------------------------------------

INSERT IGNORE INTO doc_counters (name, value) VALUES
  ('invoice', 0), ('purchase', 0), ('job', 0), ('journal', 0), ('employee', 0);

INSERT IGNORE INTO branches (id, name, code, address, manager_name, phone, email, status) VALUES
  ('central_warehouse','Central warehouse','HQ',NULL,NULL,NULL,NULL,'active'),
  ('branch_itahari', 'Itahari Branch 1', 'ITH-01', 'Itahari, Sunsari', 'Showroom Manager', '', '', 'active');

INSERT IGNORE INTO roles (id, name, description) VALUES
  ('owner', 'Owner', 'Full access to all features and data'),
  ('admin', 'Admin', 'Administrative access, can manage users and settings'),
  ('sales_exec', 'Sales Executive', 'Can create sales, view stock and customers'),
  ('accountant', 'Accountant', 'Can view and create accounting entries'),
  ('service_advisor', 'Service Advisor', 'Can create and manage service jobs'),
  ('purchasing', 'Purchasing Officer', 'Can manage suppliers and purchase orders'),
  ('branch_mgr', 'Branch Manager', 'Can manage branch-specific data');

INSERT IGNORE INTO permissions (id, `key`, `label`, sort_order) VALUES
  ('p_dashboard', 'dashboard', 'Dashboard', 1),
  ('p_customers', 'customers', 'Customers / Inquiries', 2),
  ('p_stock', 'stock', 'Vehicle Stock', 3),
  ('p_sales', 'sales', 'Sales', 4),
  ('p_rc', 'rc', 'RC Management', 5),
  ('p_reports', 'reports', 'Reports', 6),
  ('p_employees', 'employees', 'Employees', 7),
  ('p_expenses', 'expenses', 'Expenses', 8),
  ('p_settings', 'settings', 'Settings', 9),
  ('p_purchasing', 'purchasing', 'Purchasing', 10),
  ('p_branches', 'branches', 'Branches', 11),
  ('p_accounting', 'accounting', 'Accounting', 12),
  ('p_service', 'service', 'Service Center', 13);

INSERT IGNORE INTO role_permissions (id, role_id, permission_id, allow) VALUES
  ('rp_owner_dashboard', 'owner', 'p_dashboard', 1),
  ('rp_owner_customers', 'owner', 'p_customers', 1),
  ('rp_owner_stock', 'owner', 'p_stock', 1),
  ('rp_owner_sales', 'owner', 'p_sales', 1),
  ('rp_owner_rc', 'owner', 'p_rc', 1),
  ('rp_owner_reports', 'owner', 'p_reports', 1),
  ('rp_owner_employees', 'owner', 'p_employees', 1),
  ('rp_owner_expenses', 'owner', 'p_expenses', 1),
  ('rp_owner_settings', 'owner', 'p_settings', 1),
  ('rp_owner_purchasing', 'owner', 'p_purchasing', 1),
  ('rp_owner_branches', 'owner', 'p_branches', 1),
  ('rp_owner_accounting', 'owner', 'p_accounting', 1),
  ('rp_owner_service', 'owner', 'p_service', 1),
  ('rp_admin_dashboard', 'admin', 'p_dashboard', 1),
  ('rp_admin_customers', 'admin', 'p_customers', 1),
  ('rp_admin_stock', 'admin', 'p_stock', 1),
  ('rp_admin_sales', 'admin', 'p_sales', 1),
  ('rp_admin_rc', 'admin', 'p_rc', 1),
  ('rp_admin_reports', 'admin', 'p_reports', 1),
  ('rp_admin_employees', 'admin', 'p_employees', 1),
  ('rp_admin_expenses', 'admin', 'p_expenses', 1),
  ('rp_admin_settings', 'admin', 'p_settings', 1),
  ('rp_admin_purchasing', 'admin', 'p_purchasing', 1),
  ('rp_admin_branches', 'admin', 'p_branches', 1),
  ('rp_admin_accounting', 'admin', 'p_accounting', 1),
  ('rp_admin_service', 'admin', 'p_service', 1);

INSERT IGNORE INTO role_permissions (id, role_id, permission_id, allow) VALUES
  ('rp_sales_dashboard', 'sales_exec', 'p_dashboard', 1),
  ('rp_sales_customers', 'sales_exec', 'p_customers', 1),
  ('rp_sales_stock', 'sales_exec', 'p_stock', 1),
  ('rp_sales_sales', 'sales_exec', 'p_sales', 1),
  ('rp_sales_rc', 'sales_exec', 'p_rc', 1),
  ('rp_sales_reports', 'sales_exec', 'p_reports', 1),
  ('rp_acc_dashboard', 'accountant', 'p_dashboard', 1),
  ('rp_acc_sales', 'accountant', 'p_sales', 1),
  ('rp_acc_reports', 'accountant', 'p_reports', 1),
  ('rp_acc_expenses', 'accountant', 'p_expenses', 1),
  ('rp_acc_accounting', 'accountant', 'p_accounting', 1),
  ('rp_svc_dashboard', 'service_advisor', 'p_dashboard', 1),
  ('rp_svc_customers', 'service_advisor', 'p_customers', 1),
  ('rp_svc_stock', 'service_advisor', 'p_stock', 1),
  ('rp_svc_service', 'service_advisor', 'p_service', 1),
  ('rp_pur_dashboard', 'purchasing', 'p_dashboard', 1),
  ('rp_pur_stock', 'purchasing', 'p_stock', 1),
  ('rp_pur_purchasing', 'purchasing', 'p_purchasing', 1),
  ('rp_pur_reports', 'purchasing', 'p_reports', 1),
  ('rp_bm_dashboard', 'branch_mgr', 'p_dashboard', 1),
  ('rp_bm_customers', 'branch_mgr', 'p_customers', 1),
  ('rp_bm_stock', 'branch_mgr', 'p_stock', 1),
  ('rp_bm_sales', 'branch_mgr', 'p_sales', 1),
  ('rp_bm_rc', 'branch_mgr', 'p_rc', 1),
  ('rp_bm_reports', 'branch_mgr', 'p_reports', 1),
  ('rp_bm_employees', 'branch_mgr', 'p_employees', 1),
  ('rp_bm_expenses', 'branch_mgr', 'p_expenses', 1),
  ('rp_bm_purchasing', 'branch_mgr', 'p_purchasing', 1),
  ('rp_bm_accounting', 'branch_mgr', 'p_accounting', 1),
  ('rp_bm_service', 'branch_mgr', 'p_service', 1),
  ('rp_bm_branches', 'branch_mgr', 'p_branches', 1);

INSERT IGNORE INTO expense_categories (id, name, sort_order) VALUES
  ('ec_rent', 'Rent', 1),
  ('ec_utilities', 'Utilities', 2),
  ('ec_salaries', 'Salaries', 3),
  ('ec_transport', 'Transport', 4),
  ('ec_marketing', 'Marketing', 5),
  ('ec_maintenance', 'Maintenance', 6),
  ('ec_office', 'Office Supplies', 7),
  ('ec_other', 'Other', 8);

INSERT IGNORE INTO chart_of_accounts (id, code, name, type, status) VALUES
  ('acc_1000', '1000', 'Cash', 'asset', 'active'),
  ('acc_1010', '1010', 'Bank', 'asset', 'active'),
  ('acc_1100', '1100', 'Accounts Receivable', 'asset', 'active'),
  ('acc_1200', '1200', 'Inventory', 'asset', 'active'),
  ('acc_2000', '2000', 'Accounts Payable', 'liability', 'active'),
  ('acc_3000', '3000', 'Owner''s Equity', 'equity', 'active'),
  ('acc_4000', '4000', 'Vehicle Sales Revenue', 'income', 'active'),
  ('acc_4100', '4100', 'Service Revenue', 'income', 'active'),
  ('acc_5000', '5000', 'Cost of Goods Sold', 'expense', 'active'),
  ('acc_5100', '5100', 'Rent Expense', 'expense', 'active'),
  ('acc_5200', '5200', 'Salaries Expense', 'expense', 'active'),
  ('acc_5300', '5300', 'Utilities Expense', 'expense', 'active'),
  ('acc_5400', '5400', 'Transport Expense', 'expense', 'active'),
  ('acc_5900', '5900', 'Other Expenses', 'expense', 'active');

INSERT IGNORE INTO settings (`key`, value) VALUES
  ('company_name', 'Alfa Green'),
  ('company_address', 'Itahari, Sunsari, Nepal'),
  ('company_phone', ''),
  ('company_email', ''),
  ('logo_url', ''),
  ('tax_percent', '13'),
  ('currency', 'NPR'),
  ('currency_symbol', 'Rs. '),
  ('invoice_prefix', 'AG'),
  ('low_stock_threshold', '3'),
  ('notify_low_stock', 'true'),
  ('notify_low_stock_parts', 'true'),
  ('notify_rc_pending', 'true'),
  ('notify_follow_up', 'true'),
  ('notify_employee_birthday', 'true');

-- Default admin login: admin@alfagreen.com / admin123 (hash verified with bcryptjs)
INSERT IGNORE INTO users (id, email, password_hash, full_name) VALUES
  ('admin-user', 'admin@alfagreen.com', '$2a$12$5XLkBGw4.VCVzX2Y1ZMMmuvlGuvnSv3XLgoL3lWReRfAUf0x4P6/W', 'System Administrator');

INSERT IGNORE INTO user_profiles (id, auth_user_id, email, full_name, role_id, branch_id, status) VALUES
  ('admin-profile', 'admin-user', 'admin@alfagreen.com', 'System Administrator', 'owner', 'branch_itahari', 'active');

-- -----------------------------------------------------
-- Views used by the frontend
-- -----------------------------------------------------

CREATE OR REPLACE VIEW v_ledger AS
SELECT
  je.id AS entry_id,
  je.entry_date,
  je.entry_number,
  je.description AS entry_description,
  je.source_type,
  je.source_id,
  je.branch_id,
  coa.id AS account_id,
  coa.code AS account_code,
  coa.name AS account_name,
  coa.type AS account_type,
  jl.debit,
  jl.credit,
  SUM(jl.debit - jl.credit) OVER (
    PARTITION BY coa.id ORDER BY je.entry_date, je.created_at, jl.id
  ) AS running_balance
FROM journal_entry_lines jl
JOIN journal_entries je ON je.id = jl.entry_id
JOIN chart_of_accounts coa ON coa.id = jl.account_id;

CREATE OR REPLACE VIEW v_cash_book AS
SELECT * FROM v_ledger WHERE account_code = '1000';

CREATE OR REPLACE VIEW v_bank_book AS
SELECT * FROM v_ledger WHERE account_code = '1010';

CREATE OR REPLACE VIEW v_vehicle_movement AS
SELECT
  it.vehicle_id,
  bf.name AS from_branch,
  bt.name AS to_branch,
  it.status,
  it.created_at,
  it.notes
FROM inventory_transfers it
LEFT JOIN branches bf ON bf.id = it.from_branch_id
LEFT JOIN branches bt ON bt.id = it.to_branch_id;

CREATE OR REPLACE VIEW v_daily_sales AS
SELECT DATE(sale_date) AS sale_date, COUNT(*) AS units, SUM(sale_price) AS revenue
FROM sales GROUP BY DATE(sale_date);

CREATE OR REPLACE VIEW v_monthly_sales AS
SELECT DATE_FORMAT(sale_date, '%Y-%m') AS month, COUNT(*) AS units, SUM(sale_price) AS revenue
FROM sales GROUP BY DATE_FORMAT(sale_date, '%Y-%m');

CREATE OR REPLACE VIEW v_stock_summary AS
SELECT model, status, COUNT(*) AS units, SUM(selling_price) AS value
FROM vehicles GROUP BY model, status;

CREATE OR REPLACE VIEW v_inquiry_summary AS
SELECT classification, status, COUNT(*) AS count
FROM inquiries GROUP BY classification, status;

CREATE OR REPLACE VIEW v_top_models AS
SELECT v.model, COUNT(*) AS units_sold
FROM sales s JOIN vehicles v ON v.id = s.vehicle_id
GROUP BY v.model ORDER BY units_sold DESC;

CREATE OR REPLACE VIEW v_salesperson_ranking AS
SELECT COALESCE(salesperson, 'Unassigned') AS salesperson,
       COUNT(*) AS units_sold,
       SUM(sale_price) AS revenue
FROM sales GROUP BY COALESCE(salesperson, 'Unassigned')
ORDER BY units_sold DESC;

CREATE OR REPLACE VIEW v_conversion_funnel AS
SELECT
  COUNT(*) AS total_inquiries,
  SUM(status = 'converted') AS converted,
  SUM(status = 'open') AS open_count,
  SUM(status = 'closed') AS closed_count
FROM inquiries;

-- -----------------------------------------------------
-- Triggers that mirror the original database side effects
-- -----------------------------------------------------

DELIMITER $$

-- Sales: invoice number, vehicle check, then status/payment/RC/notification side effects
DROP TRIGGER IF EXISTS trg_sales_bi$$
CREATE TRIGGER trg_sales_bi BEFORE INSERT ON sales
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_branch VARCHAR(128);
  DECLARE n INT;
  DECLARE prefix VARCHAR(20);
  IF NEW.invoice_number IS NULL OR NEW.invoice_number = '' THEN
    SELECT COALESCE(value, 0) INTO n FROM doc_counters WHERE name = 'invoice' FOR UPDATE;
    SET n = n + 1;
    UPDATE doc_counters SET value = n WHERE name = 'invoice';
    SELECT COALESCE(value, 'AG') INTO prefix FROM settings WHERE `key` = 'invoice_prefix' LIMIT 1;
    SET NEW.invoice_number = CONCAT(COALESCE(prefix, 'AG'), '-', LPAD(n, 4, '0'));
  END IF;
  SELECT status, branch_id INTO v_status, v_branch FROM vehicles WHERE id = NEW.vehicle_id;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Vehicle not found';
  END IF;
  IF v_status <> 'available' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'This vehicle is not available for sale';
  END IF;
  IF NEW.branch_id IS NULL OR NEW.branch_id = '' THEN
    SET NEW.branch_id = v_branch;
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_sales_ai$$
CREATE TRIGGER trg_sales_ai AFTER INSERT ON sales
FOR EACH ROW
BEGIN
  DECLARE v_reg VARCHAR(100);
  UPDATE vehicles SET status = 'sold', reserved_for_customer_id = NULL, reserved_until = NULL
    WHERE id = NEW.vehicle_id;
  SELECT registration_number INTO v_reg FROM vehicles WHERE id = NEW.vehicle_id;
  INSERT INTO payments (id, sale_id, customer_id, total_amount, paid_amount, remaining_amount, status, payment_date, payment_mode)
  VALUES (CONCAT('pay_', REPLACE(UUID(), '-', '')), NEW.id, NEW.customer_id, NEW.sale_price, 0, NEW.sale_price,
          'remaining', NEW.sale_date, NEW.payment_method);
  INSERT INTO rc_records (id, sale_id, customer_id, vehicle_id, registration_number, pass_type, rc_status)
  VALUES (CONCAT('rc_', REPLACE(UUID(), '-', '')), NEW.id, NEW.customer_id, NEW.vehicle_id, v_reg, 'required', 'pending');
  IF NEW.inquiry_id IS NOT NULL AND NEW.inquiry_id <> '' THEN
    UPDATE inquiries SET status = 'converted' WHERE id = NEW.inquiry_id;
  END IF;
  INSERT INTO notifications (id, user_id, title, message, type, is_read, link_panel)
  VALUES (CONCAT('ntf_', REPLACE(UUID(), '-', '')), NULL, 'Payment due',
          CONCAT('Invoice ', NEW.invoice_number, ' has remaining balance ', FORMAT(NEW.sale_price, 2)),
          'payment_due', 0, 'payments');
END$$

DROP TRIGGER IF EXISTS trg_sales_ad$$
CREATE TRIGGER trg_sales_ad AFTER DELETE ON sales
FOR EACH ROW
BEGIN
  UPDATE vehicles SET status = 'available', reserved_for_customer_id = NULL, reserved_until = NULL
    WHERE id = OLD.vehicle_id;
  IF OLD.inquiry_id IS NOT NULL AND OLD.inquiry_id <> '' THEN
    UPDATE inquiries SET status = 'open' WHERE id = OLD.inquiry_id AND status = 'converted';
  END IF;
END$$

-- Payment history rolls up into the payments header
DROP TRIGGER IF EXISTS trg_payment_history_ai$$
CREATE TRIGGER trg_payment_history_ai AFTER INSERT ON payment_history
FOR EACH ROW
BEGIN
  UPDATE payments
    SET paid_amount = paid_amount + NEW.amount,
        remaining_amount = GREATEST(total_amount - paid_amount, 0),
        status = CASE
          WHEN total_amount - paid_amount <= 0 THEN 'paid'
          WHEN paid_amount > 0 THEN 'advance'
          ELSE 'remaining' END
    WHERE id = NEW.payment_id;
END$$

DROP TRIGGER IF EXISTS trg_payment_history_au$$
CREATE TRIGGER trg_payment_history_au AFTER UPDATE ON payment_history
FOR EACH ROW
BEGIN
  UPDATE payments
    SET paid_amount = GREATEST(paid_amount - OLD.amount + NEW.amount, 0),
        remaining_amount = GREATEST(total_amount - paid_amount, 0),
        status = CASE
          WHEN total_amount - paid_amount <= 0 THEN 'paid'
          WHEN paid_amount > 0 THEN 'advance'
          ELSE 'remaining' END
    WHERE id = NEW.payment_id;
END$$

DROP TRIGGER IF EXISTS trg_payment_history_ad$$
CREATE TRIGGER trg_payment_history_ad AFTER DELETE ON payment_history
FOR EACH ROW
BEGIN
  UPDATE payments
    SET paid_amount = GREATEST(paid_amount - OLD.amount, 0),
        remaining_amount = GREATEST(total_amount - paid_amount, 0),
        status = CASE
          WHEN total_amount - paid_amount <= 0 THEN 'paid'
          WHEN paid_amount > 0 THEN 'advance'
          ELSE 'remaining' END
    WHERE id = OLD.payment_id;
END$$

-- Spare part stock ledger keeps quantity_in_stock in sync
DROP TRIGGER IF EXISTS trg_spare_part_tx_ai$$
CREATE TRIGGER trg_spare_part_tx_ai AFTER INSERT ON spare_part_transactions
FOR EACH ROW
BEGIN
  UPDATE spare_parts SET quantity_in_stock = quantity_in_stock + NEW.quantity_change
    WHERE id = NEW.spare_part_id;
END$$

-- Service jobs: auto job number, total cost, part usage deducts stock
DROP TRIGGER IF EXISTS trg_service_jobs_bi$$
CREATE TRIGGER trg_service_jobs_bi BEFORE INSERT ON service_jobs
FOR EACH ROW
BEGIN
  DECLARE n INT;
  IF NEW.job_number IS NULL OR NEW.job_number = '' THEN
    SELECT COALESCE(value, 0) INTO n FROM doc_counters WHERE name = 'job' FOR UPDATE;
    SET n = n + 1;
    UPDATE doc_counters SET value = n WHERE name = 'job';
    SET NEW.job_number = CONCAT('JOB-', LPAD(n, 4, '0'));
  END IF;
  SET NEW.parts_cost = COALESCE(NEW.parts_cost, 0);
  SET NEW.total_cost = COALESCE(NEW.labor_cost, 0) + COALESCE(NEW.parts_cost, 0);
END$$

DROP TRIGGER IF EXISTS trg_service_jobs_bu$$
CREATE TRIGGER trg_service_jobs_bu BEFORE UPDATE ON service_jobs
FOR EACH ROW
BEGIN
  SET NEW.total_cost = COALESCE(NEW.labor_cost, 0) + COALESCE(NEW.parts_cost, 0);
END$$

DROP TRIGGER IF EXISTS trg_service_job_parts_ai$$
CREATE TRIGGER trg_service_job_parts_ai AFTER INSERT ON service_job_parts
FOR EACH ROW
BEGIN
  INSERT INTO spare_part_transactions (id, spare_part_id, type, quantity_change, unit_price, reference_note)
  VALUES (CONCAT('spt_', REPLACE(UUID(), '-', '')), NEW.spare_part_id, 'service_use', -ABS(NEW.quantity),
          NEW.unit_price, CONCAT('Service job ', NEW.job_id));
  UPDATE service_jobs
    SET parts_cost = parts_cost + (NEW.quantity * NEW.unit_price),
        total_cost = labor_cost + parts_cost + (NEW.quantity * NEW.unit_price)
    WHERE id = NEW.job_id;
END$$

-- Purchases: auto PO number, cost, and vehicle creation on approval
DROP TRIGGER IF EXISTS trg_purchases_bi$$
CREATE TRIGGER trg_purchases_bi BEFORE INSERT ON purchases
FOR EACH ROW
BEGIN
  DECLARE n INT;
  IF NEW.purchase_number IS NULL OR NEW.purchase_number = '' THEN
    SELECT COALESCE(value, 0) INTO n FROM doc_counters WHERE name = 'purchase' FOR UPDATE;
    SET n = n + 1;
    UPDATE doc_counters SET value = n WHERE name = 'purchase';
    SET NEW.purchase_number = CONCAT('PO-', LPAD(n, 4, '0'));
  END IF;
  SET NEW.total_cost = COALESCE(NEW.transport_cost, 0) + COALESCE(NEW.other_charges, 0);
END$$

DROP TRIGGER IF EXISTS trg_purchases_bu$$
CREATE TRIGGER trg_purchases_bu BEFORE UPDATE ON purchases
FOR EACH ROW
BEGIN
  IF NEW.approval_status = 'approved' AND OLD.approval_status <> 'approved' AND NEW.approved_at IS NULL THEN
    SET NEW.approved_at = NOW();
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_purchases_au$$
CREATE TRIGGER trg_purchases_au AFTER UPDATE ON purchases
FOR EACH ROW
BEGIN
  IF NEW.approval_status = 'approved' AND OLD.approval_status <> 'approved' THEN
    INSERT INTO vehicles (id, chassis_number, model, variant, color, purchase_price, selling_price,
                          branch_id, branch_name, status, notes)
    SELECT CONCAT('veh_', REPLACE(UUID(), '-', '')), pi.chassis_number, pi.model, pi.variant, pi.color,
           pi.unit_price, 0, NEW.branch_id,
           (SELECT name FROM branches WHERE id = NEW.branch_id),
           'available', CONCAT('From purchase ', NEW.purchase_number)
    FROM purchase_items pi
    WHERE pi.purchase_id = NEW.id;
  END IF;
END$$

-- Inventory transfers lock and move the vehicle
DROP TRIGGER IF EXISTS trg_transfers_ai$$
CREATE TRIGGER trg_transfers_ai AFTER INSERT ON inventory_transfers
FOR EACH ROW
BEGIN
  UPDATE vehicles SET status = 'in_transit' WHERE id = NEW.vehicle_id;
END$$

DROP TRIGGER IF EXISTS trg_transfers_au$$
CREATE TRIGGER trg_transfers_au AFTER UPDATE ON inventory_transfers
FOR EACH ROW
BEGIN
  IF NEW.status = 'received' AND OLD.status <> 'received' THEN
    UPDATE vehicles
      SET branch_id = NEW.to_branch_id,
          branch_name = (SELECT name FROM branches WHERE id = NEW.to_branch_id),
          status = 'available'
      WHERE id = NEW.vehicle_id;
  ELSEIF NEW.status IN ('rejected', 'cancelled') AND OLD.status <> 'received' THEN
    UPDATE vehicles SET status = 'available' WHERE id = NEW.vehicle_id;
  END IF;
END$$

-- Employees: auto employee code
DROP TRIGGER IF EXISTS trg_employees_bi$$
CREATE TRIGGER trg_employees_bi BEFORE INSERT ON employees
FOR EACH ROW
BEGIN
  DECLARE n INT;
  IF NEW.employee_code IS NULL OR NEW.employee_code = '' THEN
    SELECT COALESCE(value, 0) INTO n FROM doc_counters WHERE name = 'employee' FOR UPDATE;
    SET n = n + 1;
    UPDATE doc_counters SET value = n WHERE name = 'employee';
    SET NEW.employee_code = CONCAT('EMP-', LPAD(n, 4, '0'));
  END IF;
END$$

-- Journal entries: auto entry number
DROP TRIGGER IF EXISTS trg_journal_entries_bi$$
CREATE TRIGGER trg_journal_entries_bi BEFORE INSERT ON journal_entries
FOR EACH ROW
BEGIN
  DECLARE n INT;
  IF NEW.entry_number IS NULL OR NEW.entry_number = '' THEN
    SELECT COALESCE(value, 0) INTO n FROM doc_counters WHERE name = 'journal' FOR UPDATE;
    SET n = n + 1;
    UPDATE doc_counters SET value = n WHERE name = 'journal';
    SET NEW.entry_number = CONCAT('JE-', LPAD(n, 4, '0'));
  END IF;
END$$

DELIMITER ;

DELIMITER $$

-- Vehicles: keep branch_name in sync with branch_id (frontend reads branch_name)
DROP TRIGGER IF EXISTS trg_vehicles_bi$$
CREATE TRIGGER trg_vehicles_bi BEFORE INSERT ON vehicles
FOR EACH ROW
BEGIN
  IF (NEW.branch_name IS NULL OR NEW.branch_name = '') AND NEW.branch_id IS NOT NULL THEN
    SET NEW.branch_name = (SELECT name FROM branches WHERE id = NEW.branch_id);
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_vehicles_bu$$
CREATE TRIGGER trg_vehicles_bu BEFORE UPDATE ON vehicles
FOR EACH ROW
BEGIN
  IF NEW.branch_id IS NOT NULL AND (NEW.branch_id <> OLD.branch_id OR NEW.branch_name IS NULL) THEN
    SET NEW.branch_name = (SELECT name FROM branches WHERE id = NEW.branch_id);
  END IF;
END$$

DELIMITER ;
