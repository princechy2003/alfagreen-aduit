-- Run after warehouse.sql on the selected ERP database.
CREATE TABLE IF NOT EXISTS import_shipments (
  id VARCHAR(36) PRIMARY KEY,
  batch VARCHAR(64) NOT NULL UNIQUE,
  supplier_id VARCHAR(128) NOT NULL,
  supplier_name VARCHAR(255) NOT NULL,
  invoice VARCHAR(80) NOT NULL,
  origin VARCHAR(10) NOT NULL,
  currency VARCHAR(3) NOT NULL,
  fx DECIMAL(14,6) NOT NULL,
  freight DECIMAL(15,2) NOT NULL,
  customs DECIMAL(15,2) NOT NULL,
  other_cost DECIMAL(15,2) NOT NULL,
  landed DECIMAL(15,2) NOT NULL,
  created_by VARCHAR(128) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY supplier_invoice(supplier_id,invoice),
  FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS import_units (
  vehicle_id VARCHAR(128) PRIMARY KEY,
  shipment_id VARCHAR(36) NOT NULL,
  chassis VARCHAR(100) NOT NULL UNIQUE,
  invoice_value DECIMAL(15,2) NOT NULL,
  landed DECIMAL(12,2) NOT NULL,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id),
  FOREIGN KEY (shipment_id) REFERENCES import_shipments(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
