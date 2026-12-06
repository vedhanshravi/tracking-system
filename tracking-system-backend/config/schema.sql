-- PostgreSQL schema for Tracking System
-- Safe to run repeatedly: all objects use IF NOT EXISTS / ON CONFLICT.

CREATE TABLE IF NOT EXISTS subscriptions (
  id SERIAL PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE,
  tier INTEGER NOT NULL DEFAULT 1,
  max_vehicles INTEGER NOT NULL DEFAULT 2,
  price INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO subscriptions (name, tier, max_vehicles, price, description, is_active)
VALUES
  ('Gold', 1, 2, 199, 'Best for personal vehicle tracking and essential support.', TRUE),
  ('Platinum', 2, 5, 299, 'Ideal for multiple vehicles with extended support.', TRUE),
  ('Diamond', 3, 10, 499, 'Premium access for fleets and advanced needs.', TRUE)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100),
  password VARCHAR(255) NOT NULL,
  phone VARCHAR(20),
  role VARCHAR(20) DEFAULT 'user',
  created_at TIMESTAMP DEFAULT NOW(),
  first_name VARCHAR(50),
  middle_name VARCHAR(50),
  last_name VARCHAR(50),
  alternate_phone VARCHAR(20),
  city VARCHAR(100),
  state VARCHAR(100),
  country VARCHAR(100),
  postal_code VARCHAR(20),
  address_line1 VARCHAR(255),
  address_line2 VARCHAR(255),
  subscription_id INTEGER REFERENCES subscriptions(id),
  subscription_start TIMESTAMP,
  subscription_end TIMESTAMP,
  subscription_tier INTEGER DEFAULT 1
);

ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique_idx
  ON users(phone) WHERE phone IS NOT NULL;

CREATE TABLE IF NOT EXISTS password_reset_otps (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  otp VARCHAR(10) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  subscription_id INTEGER REFERENCES subscriptions(id),
  razorpay_order_id VARCHAR(100),
  razorpay_payment_id VARCHAR(100),
  razorpay_signature VARCHAR(255),
  amount INTEGER NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'INR',
  status VARCHAR(50) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehicles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_number VARCHAR(100),
  vehicle_display_name VARCHAR(255),
  owner_name VARCHAR(255) NOT NULL,
  owner_phone VARCHAR(20) NOT NULL,
  emergency_contact VARCHAR(20) NOT NULL,
  rc_document VARCHAR(255),
  adhar_document VARCHAR(255),
  rc_document_name VARCHAR(255),
  adhar_document_name VARCHAR(255),
  rc_document_data BYTEA,
  adhar_document_data BYTEA,
  is_verified BOOLEAN DEFAULT FALSE,
  is_deleted BOOLEAN DEFAULT FALSE,
  do_not_disturb BOOLEAN DEFAULT FALSE,
  verified_by VARCHAR(255),
  verified_at TIMESTAMP,
  verification_status VARCHAR(50) DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS vehicle_display_name VARCHAR(255);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS do_not_disturb BOOLEAN DEFAULT FALSE;
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS rc_document_data BYTEA;
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS adhar_document_data BYTEA;
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS verified_by VARCHAR(255);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP;
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS verification_status VARCHAR(50) DEFAULT 'pending';
ALTER TABLE vehicles ALTER COLUMN vehicle_number DROP NOT NULL;
ALTER TABLE vehicles ALTER COLUMN rc_document DROP NOT NULL;
ALTER TABLE vehicles ALTER COLUMN adhar_document DROP NOT NULL;
ALTER TABLE vehicles ALTER COLUMN rc_document_name DROP NOT NULL;
ALTER TABLE vehicles ALTER COLUMN adhar_document_name DROP NOT NULL;
UPDATE vehicles SET is_deleted = FALSE WHERE is_deleted IS NULL;

CREATE INDEX IF NOT EXISTS idx_vehicles_user_id ON vehicles(user_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_vehicle_number ON vehicles(vehicle_number);
CREATE INDEX IF NOT EXISTS idx_vehicles_is_deleted ON vehicles(is_deleted);

CREATE TABLE IF NOT EXISTS scans (
  id SERIAL PRIMARY KEY,
  vehicle_id INTEGER NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  ip_address VARCHAR(45),
  city VARCHAR(255),
  country VARCHAR(255),
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  map_url TEXT,
  scan_image VARCHAR(255),
  scan_image_name VARCHAR(255),
  scanned_at TIMESTAMP DEFAULT NOW()
);

ALTER TABLE scans ADD COLUMN IF NOT EXISTS scan_image VARCHAR(255);
ALTER TABLE scans ADD COLUMN IF NOT EXISTS scan_image_name VARCHAR(255);
CREATE INDEX IF NOT EXISTS idx_scans_vehicle_id ON scans(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_scans_scanned_at ON scans(scanned_at);

CREATE TABLE IF NOT EXISTS qr_codes (
  id SERIAL PRIMARY KEY,
  qr_code_value VARCHAR(500) UNIQUE NOT NULL,
  dealer_id INTEGER,
  dealer_name VARCHAR(255),
  status VARCHAR(50) NOT NULL DEFAULT 'Available',
  activator_id VARCHAR(255),
  activated_by_id INTEGER,
  activated_date TIMESTAMP,
  vehicle_id INTEGER REFERENCES vehicles(id) ON DELETE SET NULL,
  assigned_date TIMESTAMP,
  created_date TIMESTAMP DEFAULT NOW(),
  created_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_by_name VARCHAR(255),
  updated_date TIMESTAMP DEFAULT NOW(),
  replaced_by_qr_code_id INTEGER REFERENCES qr_codes(id) ON DELETE SET NULL,
  CONSTRAINT valid_status CHECK (status IN ('Available', 'Assigned', 'Sold', 'Generated', 'Activated', 'Replaced'))
);

CREATE TABLE IF NOT EXISTS qr_code_audit_logs (
  id SERIAL PRIMARY KEY,
  qr_code_id INTEGER REFERENCES qr_codes(id) ON DELETE CASCADE,
  action VARCHAR(100) NOT NULL,
  details JSONB,
  performed_by_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  timestamp TIMESTAMP DEFAULT NOW(),
  ip_address VARCHAR(45),
  user_agent TEXT
);

CREATE INDEX IF NOT EXISTS idx_qr_dealer_id ON qr_codes(dealer_id);
CREATE INDEX IF NOT EXISTS idx_qr_activator_id ON qr_codes(activator_id);
CREATE INDEX IF NOT EXISTS idx_qr_status ON qr_codes(status);
CREATE INDEX IF NOT EXISTS idx_qr_vehicle_id ON qr_codes(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_audit_qr_code_id ON qr_code_audit_logs(qr_code_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON qr_code_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON qr_code_audit_logs(timestamp);

CREATE TABLE IF NOT EXISTS help_requests (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  contact_email VARCHAR(255),
  contact_phone VARCHAR(50),
  description VARCHAR(255) NOT NULL,
  detail_description TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'Open',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
