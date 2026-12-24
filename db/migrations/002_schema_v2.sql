-- Migration 002: Upgrade v1 schema (pieces, bookings, invoices) to v2 schema in place.
-- Old tables are preserved as legacy_pieces, legacy_bookings, and legacy_invoices.
-- After verifying production data and backups, you can drop the legacy tables later with:
--   DROP TABLE IF EXISTS legacy_invoices, legacy_bookings, legacy_pieces;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Rename existing v1 tables & their conflicting indexes/constraints to legacy_*
ALTER TABLE IF EXISTS invoices RENAME TO legacy_invoices;
ALTER TABLE IF EXISTS bookings RENAME TO legacy_bookings;
ALTER TABLE IF EXISTS pieces RENAME TO legacy_pieces;

ALTER INDEX IF EXISTS idx_bookings_piece_id RENAME TO idx_legacy_bookings_piece_id;
ALTER INDEX IF EXISTS idx_bookings_status_due_date RENAME TO idx_legacy_bookings_status_due_date;
ALTER INDEX IF EXISTS idx_pieces_status RENAME TO idx_legacy_pieces_status;
ALTER INDEX IF EXISTS idx_pieces_category RENAME TO idx_legacy_pieces_category;

ALTER INDEX IF EXISTS invoices_pkey RENAME TO legacy_invoices_pkey;
ALTER INDEX IF EXISTS invoices_booking_id_key RENAME TO legacy_invoices_booking_id_key;
ALTER INDEX IF EXISTS invoices_invoice_number_key RENAME TO legacy_invoices_invoice_number_key;
ALTER INDEX IF EXISTS bookings_pkey RENAME TO legacy_bookings_pkey;
ALTER INDEX IF EXISTS pieces_pkey RENAME TO legacy_pieces_pkey;

-- 2. Shared trigger functions
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_booking_items_dates()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.rent_date IS DISTINCT FROM OLD.rent_date OR NEW.due_date IS DISTINCT FROM OLD.due_date THEN
    UPDATE booking_items
    SET rent_date = NEW.rent_date,
        due_date = NEW.due_date
    WHERE booking_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3. Sequences (preserve existing invoice_number_seq, add piece_sku_seq & booking_no_seq)
CREATE SEQUENCE IF NOT EXISTS piece_sku_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS booking_no_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;

-- 4. Create v2 tables
CREATE TABLE shop_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  late_fee_per_day NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (late_fee_per_day >= 0),
  late_fee_grace_days INTEGER NOT NULL DEFAULT 0 CHECK (late_fee_grace_days >= 0),
  default_rental_days INTEGER NOT NULL DEFAULT 3 CHECK (default_rental_days >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_categories_name_lower ON categories (lower(btrim(name)));

CREATE TABLE pieces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE DEFAULT ('BJ-' || lpad(nextval('piece_sku_seq')::text, 4, '0')),
  name TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  size TEXT NOT NULL,
  color TEXT,
  description TEXT,
  rent_price NUMERIC(10, 2) NOT NULL CHECK (rent_price >= 0),
  default_deposit NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (default_deposit >= 0),
  purchase_price NUMERIC(10, 2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  photo_key TEXT,
  legacy_photo_url TEXT,
  condition_notes TEXT,
  operational_status TEXT NOT NULL DEFAULT 'active' CHECK (operational_status IN ('active', 'in_cleaning', 'maintenance')),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_pieces_category_id ON pieces (category_id);
CREATE INDEX idx_pieces_name_trgm ON pieces USING gin (name gin_trgm_ops);
CREATE INDEX idx_pieces_active_non_archived ON pieces (operational_status) WHERE archived_at IS NULL;

CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  alt_phone TEXT,
  address TEXT,
  city TEXT,
  id_proof_type TEXT CHECK (id_proof_type IS NULL OR id_proof_type IN ('aadhaar', 'pan', 'driving_license', 'voter_id', 'passport', 'other')),
  id_proof_last4 CHAR(4) CHECK (id_proof_last4 IS NULL OR id_proof_last4 ~ '^[A-Za-z0-9]{4}$'),
  notes TEXT,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_customers_phone_active_unique ON customers (phone) WHERE archived_at IS NULL;
CREATE INDEX idx_customers_full_name_trgm ON customers USING gin (full_name gin_trgm_ops);
CREATE INDEX idx_customers_phone_trgm ON customers USING gin (phone gin_trgm_ops);
CREATE INDEX idx_customers_not_archived ON customers (created_at DESC) WHERE archived_at IS NULL;

CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_no TEXT NOT NULL UNIQUE DEFAULT ('BK-' || lpad(nextval('booking_no_seq')::text, 4, '0')),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'active', 'returned', 'cancelled')),
  rent_date DATE NOT NULL,
  due_date DATE NOT NULL,
  event_date DATE,
  picked_up_at TIMESTAMPTZ,
  returned_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  discount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  deposit_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  late_fee_per_day NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (late_fee_per_day >= 0),
  late_fee_charged NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (late_fee_charged >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_bookings_dates CHECK (due_date >= rent_date),
  CONSTRAINT chk_bookings_status_timestamps CHECK (
    (status = 'reserved'  AND picked_up_at IS NULL     AND returned_at IS NULL     AND cancelled_at IS NULL) OR
    (status = 'active'    AND picked_up_at IS NOT NULL AND returned_at IS NULL     AND cancelled_at IS NULL) OR
    (status = 'returned'  AND returned_at IS NOT NULL  AND cancelled_at IS NULL) OR
    (status = 'cancelled' AND cancelled_at IS NOT NULL AND picked_up_at IS NULL     AND returned_at IS NULL)
  )
);

CREATE INDEX idx_bookings_customer_id ON bookings (customer_id);
CREATE INDEX idx_bookings_status_due_date ON bookings (status, due_date);

CREATE TABLE booking_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  piece_id UUID NOT NULL REFERENCES pieces(id) ON DELETE RESTRICT,
  rent_price NUMERIC(10, 2) NOT NULL CHECK (rent_price >= 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'picked_up', 'returned', 'cancelled')),
  rent_date DATE NOT NULL,
  due_date DATE NOT NULL,
  period DATERANGE GENERATED ALWAYS AS (daterange(rent_date, due_date, '[]')) STORED,
  condition_on_return TEXT,
  damage_note TEXT,
  damage_charge NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (damage_charge >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_booking_items_dates CHECK (due_date >= rent_date),
  CONSTRAINT uq_booking_items_booking_piece UNIQUE (booking_id, piece_id),
  CONSTRAINT excl_booking_items_piece_period EXCLUDE USING gist (piece_id WITH =, period WITH &&) WHERE (status IN ('reserved', 'picked_up'))
);

CREATE INDEX idx_booking_items_piece_id ON booking_items (piece_id);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  purpose TEXT NOT NULL CHECK (purpose IN ('rent', 'deposit', 'late_fee', 'damage', 'other')),
  amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'upi', 'card', 'bank_transfer', 'other')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reference TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_payments_booking_id ON payments (booking_id);

CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  subtotal NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  late_fee NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (late_fee >= 0),
  damage_charge NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (damage_charge >= 0),
  deposit_amount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX idx_audit_log_entity ON audit_log (entity, entity_id);
CREATE INDEX idx_audit_log_occurred_at ON audit_log (occurred_at DESC);

-- 5. Migrate data from legacy_* tables (preserving every row & UUID)

-- 5a. Categories extracted from legacy_pieces.category
WITH distinct_cats AS (
  SELECT DISTINCT ON (lower(btrim(COALESCE(NULLIF(btrim(category), ''), 'Other'))))
    btrim(COALESCE(NULLIF(btrim(category), ''), 'Other')) AS cat_name
  FROM legacy_pieces
  ORDER BY lower(btrim(COALESCE(NULLIF(btrim(category), ''), 'Other'))), created_at ASC
)
INSERT INTO categories (name, sort_order)
SELECT
  cat_name,
  ROW_NUMBER() OVER (ORDER BY cat_name ASC)
FROM distinct_cats;

-- 5b. Pieces migrated with SKU, category_id, operational_status, and photo_key conversion
WITH ik AS (
  SELECT NULLIF(rtrim(btrim(current_setting('app.imagekit_url_endpoint', true)), '/'), '') AS endpoint
),
ordered_pieces AS (
  SELECT
    lp.*,
    ROW_NUMBER() OVER (ORDER BY lp.created_at ASC, lp.id ASC) AS rn,
    ik.endpoint
  FROM legacy_pieces lp
  CROSS JOIN ik
)
INSERT INTO pieces (
  id, sku, name, category_id, size, rent_price, photo_key, legacy_photo_url,
  operational_status, created_at, updated_at
)
SELECT
  op.id,
  'BJ-' || lpad(op.rn::text, 4, '0'),
  op.name,
  c.id,
  op.size,
  op.rent_price,
  CASE
    WHEN op.photo_url IS NULL OR btrim(op.photo_url) = '' THEN NULL
    WHEN op.endpoint IS NOT NULL AND op.photo_url LIKE op.endpoint || '/%' THEN
      split_part(split_part(substring(op.photo_url FROM length(op.endpoint) + 1), '?', 1), '#', 1)
    WHEN op.photo_url LIKE '/%' THEN
      split_part(split_part(op.photo_url, '?', 1), '#', 1)
    ELSE NULL
  END AS photo_key,
  CASE
    WHEN op.photo_url IS NULL OR btrim(op.photo_url) = '' THEN NULL
    WHEN op.endpoint IS NOT NULL AND op.photo_url LIKE op.endpoint || '/%' THEN NULL
    WHEN op.photo_url LIKE '/%' THEN NULL
    ELSE op.photo_url
  END AS legacy_photo_url,
  CASE
    WHEN op.status = 'in_cleaning' THEN 'in_cleaning'
    ELSE 'active'
  END AS operational_status,
  op.created_at,
  op.created_at
FROM ordered_pieces op
JOIN categories c
  ON lower(btrim(c.name)) = lower(btrim(COALESCE(NULLIF(btrim(op.category), ''), 'Other')));

SELECT setval(
  'piece_sku_seq',
  GREATEST(1, (SELECT COUNT(*) FROM pieces)),
  (SELECT COUNT(*) > 0 FROM pieces)
);

-- 5c. Customers extracted & de-duplicated by normalized 10-digit phone (placeholder for invalid/empty phones)
CREATE TEMP TABLE _migrated_booking_customer_map ON COMMIT DROP AS
WITH raw_bookings AS (
  SELECT
    lb.*,
    regexp_replace(COALESCE(lb.customer_phone, ''), '\D', '', 'g') AS digits
  FROM legacy_bookings lb
),
normalized AS (
  SELECT
    rb.*,
    CASE
      WHEN length(rb.digits) >= 10 THEN right(rb.digits, 10)
      ELSE NULL
    END AS valid_phone
  FROM raw_bookings rb
),
with_key AS (
  SELECT
    n.*,
    CASE
      WHEN n.valid_phone IS NOT NULL THEN n.valid_phone
      ELSE 'INVALID-' || substr(replace(n.id::text, '-', ''), 1, 12)
    END AS dedup_phone,
    (n.valid_phone IS NULL) AS had_invalid_phone
  FROM normalized n
),
distinct_customers AS (
  SELECT DISTINCT ON (dedup_phone)
    gen_random_uuid() AS customer_id,
    dedup_phone,
    btrim(COALESCE(NULLIF(btrim(customer_name), ''), 'Walk-in Customer')) AS full_name,
    NULLIF(btrim(customer_address), '') AS address,
    created_at,
    had_invalid_phone
  FROM with_key
  ORDER BY dedup_phone, created_at DESC, id DESC
)
SELECT
  wk.id AS legacy_booking_id,
  dc.customer_id,
  dc.dedup_phone,
  wk.had_invalid_phone,
  wk.customer_name AS raw_customer_name,
  wk.customer_phone AS raw_customer_phone
FROM with_key wk
JOIN distinct_customers dc ON dc.dedup_phone = wk.dedup_phone;

INSERT INTO customers (id, full_name, phone, address, created_at, updated_at)
SELECT DISTINCT ON (m.customer_id)
  m.customer_id,
  btrim(COALESCE(NULLIF(btrim(lb.customer_name), ''), 'Walk-in Customer')),
  m.dedup_phone,
  NULLIF(btrim(lb.customer_address), ''),
  MIN(lb.created_at) OVER (PARTITION BY m.customer_id),
  MAX(lb.created_at) OVER (PARTITION BY m.customer_id)
FROM _migrated_booking_customer_map m
JOIN legacy_bookings lb ON lb.id = m.legacy_booking_id
ORDER BY m.customer_id, lb.created_at DESC;

-- 5d. Bookings migrated preserving IDs and assigning booking_no in created_at order
WITH ordered_bookings AS (
  SELECT
    lb.*,
    m.customer_id,
    ROW_NUMBER() OVER (ORDER BY lb.created_at ASC, lb.id ASC) AS rn
  FROM legacy_bookings lb
  JOIN _migrated_booking_customer_map m ON m.legacy_booking_id = lb.id
)
INSERT INTO bookings (
  id, booking_no, customer_id, status, rent_date, due_date,
  picked_up_at, returned_at, discount, deposit_amount,
  late_fee_per_day, late_fee_charged, created_at, updated_at
)
SELECT
  ob.id,
  'BK-' || lpad(ob.rn::text, 4, '0'),
  ob.customer_id,
  CASE WHEN ob.status = 'returned' THEN 'returned' ELSE 'active' END,
  ob.rent_date,
  ob.due_date,
  ob.created_at,
  CASE
    WHEN ob.status = 'returned' THEN COALESCE(ob.returned_at, ob.created_at)
    ELSE NULL
  END,
  0,
  CASE
    WHEN ob.deposit_enabled AND ob.deposit_amount IS NOT NULL THEN ob.deposit_amount
    ELSE 0
  END,
  0,
  0,
  ob.created_at,
  COALESCE(ob.returned_at, ob.created_at)
FROM ordered_bookings ob;

SELECT setval(
  'booking_no_seq',
  GREATEST(1, (SELECT COUNT(*) FROM bookings)),
  (SELECT COUNT(*) > 0 FROM bookings)
);

-- 5e. One booking_item per legacy booking with rent_price snapshot from piece
INSERT INTO booking_items (
  booking_id, piece_id, rent_price, status, rent_date, due_date, created_at, updated_at
)
SELECT
  lb.id,
  lb.piece_id,
  p.rent_price,
  CASE WHEN lb.status = 'returned' THEN 'returned' ELSE 'picked_up' END,
  lb.rent_date,
  lb.due_date,
  lb.created_at,
  COALESCE(lb.returned_at, lb.created_at)
FROM legacy_bookings lb
JOIN pieces p ON p.id = lb.piece_id;

-- 5f. Invoices migrated preserving IDs and numbers, with v2 snapshot columns populated
INSERT INTO invoices (
  id, booking_id, invoice_number, subtotal, discount, late_fee, damage_charge,
  deposit_amount, total_amount, lines, generated_at, created_at, updated_at
)
SELECT
  li.id,
  li.booking_id,
  li.invoice_number,
  COALESCE(bi.rent_price, 0)::numeric(10, 2) AS subtotal,
  0::numeric(10, 2) AS discount,
  0::numeric(10, 2) AS late_fee,
  0::numeric(10, 2) AS damage_charge,
  b.deposit_amount::numeric(10, 2) AS deposit_amount,
  li.total_amount,
  jsonb_build_array(
    jsonb_build_object(
      'description', p.name,
      'category', c.name,
      'size', p.size,
      'amount', bi.rent_price
    )
  ) || CASE
    WHEN b.deposit_amount > 0 THEN jsonb_build_array(
      jsonb_build_object(
        'description', 'Refundable Security Deposit',
        'category', 'Deposit',
        'size', NULL,
        'amount', b.deposit_amount
      )
    )
    ELSE '[]'::jsonb
  END AS lines,
  li.generated_at,
  li.created_at,
  li.created_at
FROM legacy_invoices li
JOIN bookings b ON b.id = li.booking_id
JOIN booking_items bi ON bi.booking_id = b.id
JOIN pieces p ON p.id = bi.piece_id
JOIN categories c ON c.id = p.category_id;

WITH max_inv AS (
  SELECT COALESCE(MAX((regexp_match(invoice_number, '(\d+)$'))[1]::bigint), 0) AS max_num
  FROM invoices
)
SELECT setval('invoice_number_seq', GREATEST(1, max_num), max_num > 0) FROM max_inv;

-- 6. Attach triggers
CREATE TRIGGER trg_shop_settings_updated_at BEFORE UPDATE ON shop_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_pieces_updated_at BEFORE UPDATE ON pieces FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_customers_updated_at BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_bookings_updated_at BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_booking_items_updated_at BEFORE UPDATE ON booking_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_bookings_sync_item_dates AFTER UPDATE OF rent_date, due_date ON bookings FOR EACH ROW EXECUTE FUNCTION sync_booking_items_dates();

-- 7. Create VIEW booking_financials
CREATE OR REPLACE VIEW booking_financials AS
WITH item_totals AS (
  SELECT
    bi.booking_id,
    COALESCE(SUM(bi.rent_price) FILTER (WHERE bi.status <> 'cancelled'), 0)::numeric(10, 2) AS rent_total,
    COALESCE(SUM(bi.damage_charge) FILTER (WHERE bi.status <> 'cancelled'), 0)::numeric(10, 2) AS damage_total
  FROM booking_items bi
  GROUP BY bi.booking_id
),
payment_totals AS (
  SELECT
    p.booking_id,
    COALESCE(SUM(
      CASE
        WHEN p.purpose <> 'deposit' THEN
          CASE WHEN p.direction = 'in' THEN p.amount ELSE -p.amount END
        ELSE 0
      END
    ), 0)::numeric(10, 2) AS paid_in_charges,
    COALESCE(SUM(
      CASE
        WHEN p.purpose = 'deposit' THEN
          CASE WHEN p.direction = 'in' THEN p.amount ELSE -p.amount END
        ELSE 0
      END
    ), 0)::numeric(10, 2) AS deposit_held
  FROM payments p
  GROUP BY p.booking_id
),
calc AS (
  SELECT
    b.id AS booking_id,
    COALESCE(it.rent_total, 0)::numeric(10, 2) AS rent_total,
    b.discount::numeric(10, 2) AS discount,
    b.late_fee_charged::numeric(10, 2) AS late_fee,
    COALESCE(it.damage_total, 0)::numeric(10, 2) AS damage_total,
    GREATEST(
      0,
      COALESCE(it.rent_total, 0) - b.discount + b.late_fee_charged + COALESCE(it.damage_total, 0)
    )::numeric(10, 2) AS charges_total,
    COALESCE(pt.paid_in_charges, 0)::numeric(10, 2) AS paid_in_charges,
    b.deposit_amount::numeric(10, 2) AS deposit_expected,
    COALESCE(pt.deposit_held, 0)::numeric(10, 2) AS deposit_held,
    CASE
      WHEN b.status = 'active' AND b.due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date
        THEN ((now() AT TIME ZONE 'Asia/Kolkata')::date - b.due_date)::int
      ELSE 0
    END AS overdue_days
  FROM bookings b
  LEFT JOIN item_totals it ON it.booking_id = b.id
  LEFT JOIN payment_totals pt ON pt.booking_id = b.id
)
SELECT
  booking_id,
  rent_total,
  discount,
  late_fee,
  damage_total,
  charges_total,
  paid_in_charges,
  GREATEST(0, charges_total - paid_in_charges)::numeric(10, 2) AS balance_due,
  deposit_expected,
  deposit_held,
  CASE
    WHEN charges_total > 0 AND paid_in_charges <= 0 THEN 'unpaid'
    WHEN paid_in_charges >= charges_total THEN 'paid'
    ELSE 'partial'
  END AS payment_status,
  overdue_days
FROM calc;
