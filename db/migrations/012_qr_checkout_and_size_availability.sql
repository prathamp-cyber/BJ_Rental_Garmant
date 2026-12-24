-- 012: Per-size availability on pieces, Payment QR settings on site_settings, and online_orders table

ALTER TABLE site_settings
  ADD COLUMN IF NOT EXISTS payment_qr_key TEXT NULL,
  ADD COLUMN IF NOT EXISTS payment_instructions TEXT NOT NULL DEFAULT 'Scan the QR code with any UPI app, pay the exact amount, and enter your UPI Transaction / Reference ID below.';

ALTER TABLE pieces
  ADD COLUMN IF NOT EXISTS size_availability JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE SEQUENCE IF NOT EXISTS online_order_no_seq START 1;

CREATE TABLE IF NOT EXISTS online_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT NOT NULL UNIQUE,
  piece_id UUID NOT NULL REFERENCES pieces(id),
  piece_name TEXT NOT NULL,
  piece_sku TEXT NULL,
  piece_photo_key TEXT NULL,
  selected_size TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_address TEXT NULL,
  customer_notes TEXT NULL,
  upi_reference_id TEXT NOT NULL,
  payment_screenshot_key TEXT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK (payment_status IN ('pending_verification', 'verified', 'rejected')),
  verified_by TEXT NULL,
  verified_at TIMESTAMPTZ NULL,
  verification_note TEXT NULL,
  idempotency_key TEXT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_orders_piece_id ON online_orders(piece_id);
CREATE INDEX IF NOT EXISTS idx_online_orders_status_created ON online_orders(payment_status, created_at DESC);
