-- Full v2 + Public Catalogue + Online QR Orders PostgreSQL schema for BJ Rental (Neon / Lakebase Postgres)
-- Fresh install schema. Apply on an empty database via: npm run db:setup

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION slugify_ascii(input_text TEXT)
RETURNS TEXT AS $$
DECLARE
  cleaned TEXT;
BEGIN
  cleaned := regexp_replace(lower(btrim(COALESCE(input_text, ''))), '[^a-z0-9]+', '-', 'g');
  cleaned := regexp_replace(cleaned, '^-+|-+$', '', 'g');
  IF cleaned = '' THEN
    RETURN 'item';
  END IF;
  RETURN left(cleaned, 70);
END;
$$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION ensure_category_slug()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    NEW.slug := slugify_ascii(NEW.name) || '-' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION ensure_piece_slug()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    NEW.slug := slugify_ascii(NEW.name) || '-' || substr(replace(NEW.id::text, '-', ''), 1, 6);
  END IF;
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
    WHERE booking_id = NEW.id
      AND item_kind = 'rent';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION sync_piece_cover_photo_key()
RETURNS TRIGGER AS $$
DECLARE
  v_piece_id UUID;
  v_cover_key TEXT;
BEGIN
  v_piece_id := COALESCE(NEW.piece_id, OLD.piece_id);
  SELECT pp.photo_key INTO v_cover_key
  FROM piece_photos pp
  WHERE pp.piece_id = v_piece_id
  ORDER BY pp.sort_order ASC, pp.created_at ASC
  LIMIT 1;

  UPDATE pieces
  SET photo_key = v_cover_key
  WHERE id = v_piece_id
    AND photo_key IS DISTINCT FROM v_cover_key;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Sequences
CREATE SEQUENCE IF NOT EXISTS piece_sku_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS booking_no_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS invoice_number_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS online_order_no_seq AS BIGINT START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;

-- 1. shop_settings (enforced single row)
CREATE TABLE IF NOT EXISTS shop_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  late_fee_per_day NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (late_fee_per_day >= 0),
  late_fee_grace_days INTEGER NOT NULL DEFAULT 0 CHECK (late_fee_grace_days >= 0),
  default_rental_days INTEGER NOT NULL DEFAULT 3 CHECK (default_rental_days >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. site_settings (public storefront settings, single row)
CREATE TABLE IF NOT EXISTS site_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  shop_name TEXT NOT NULL DEFAULT 'BJ Rental',
  tagline TEXT NOT NULL DEFAULT 'Wear Your Dream',
  phone TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  opening_hours TEXT NOT NULL DEFAULT '',
  maps_url TEXT NOT NULL DEFAULT '',
  instagram_url TEXT NOT NULL DEFAULT '',
  about_text TEXT NOT NULL DEFAULT '',
  hero_fallback_headline TEXT NOT NULL DEFAULT '',
  hero_fallback_subtext TEXT NOT NULL DEFAULT '',
  show_rent_section BOOLEAN NOT NULL DEFAULT true,
  show_prices_publicly BOOLEAN NOT NULL DEFAULT false,
  payment_qr_key TEXT NULL,
  payment_instructions TEXT NOT NULL DEFAULT 'Scan the QR code with any UPI app, pay the exact amount, and enter your UPI Transaction / Reference ID below.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO site_settings (id, shop_name, tagline, city, instagram_url)
VALUES (
  1,
  'BJ Rental',
  'Wear Your Dream',
  '',
  ''
)
ON CONFLICT (id) DO NOTHING;

-- 3. categories
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  image_key TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_lower ON categories (lower(btrim(name)));
CREATE INDEX IF NOT EXISTS idx_categories_active_order ON categories (is_active, sort_order ASC, name ASC);

-- 4. pieces
CREATE TABLE IF NOT EXISTS pieces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE DEFAULT ('BJ-' || lpad(nextval('piece_sku_seq')::text, 4, '0')),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  size TEXT NOT NULL,
  available_sizes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  size_availability JSONB NOT NULL DEFAULT '{}'::jsonb,
  color TEXT,
  description TEXT,
  rent_price NUMERIC(10, 2) CHECK (rent_price >= 0),
  sale_price NUMERIC(10, 2) CHECK (sale_price >= 0),
  sale_discount NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (sale_discount >= 0),
  default_deposit NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (default_deposit >= 0),
  purchase_price NUMERIC(10, 2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 1 CHECK (stock_quantity >= 0),
  photo_key TEXT,
  legacy_photo_url TEXT,
  condition_notes TEXT,
  operational_status TEXT NOT NULL DEFAULT 'active' CHECK (operational_status IN ('active', 'in_cleaning', 'maintenance')),
  available_for_rent BOOLEAN NOT NULL DEFAULT true,
  available_for_sale BOOLEAN NOT NULL DEFAULT true,
  listing_type TEXT NOT NULL DEFAULT 'both' CHECK (listing_type IN ('rent', 'sale', 'both')),
  is_published BOOLEAN NOT NULL DEFAULT false,
  published_at TIMESTAMPTZ,
  is_featured BOOLEAN NOT NULL DEFAULT false,
  is_sold_out BOOLEAN NOT NULL DEFAULT false,
  public_description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_pieces_availability CHECK (available_for_rent OR available_for_sale)
);

CREATE INDEX IF NOT EXISTS idx_pieces_category_id ON pieces (category_id);
CREATE INDEX IF NOT EXISTS idx_pieces_available_sizes_gin ON pieces USING gin (available_sizes);
CREATE INDEX IF NOT EXISTS idx_pieces_availability
  ON pieces (available_for_rent, available_for_sale)
  WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_pieces_name_trgm ON pieces USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_pieces_active_non_archived ON pieces (operational_status) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_pieces_public_listing
  ON pieces (is_published, display_order ASC, published_at DESC)
  WHERE archived_at IS NULL AND is_published = true;
CREATE INDEX IF NOT EXISTS idx_pieces_public_featured
  ON pieces (is_featured, published_at DESC)
  WHERE archived_at IS NULL AND is_published = true AND is_featured = true;

-- 5. piece_photos
CREATE TABLE IF NOT EXISTS piece_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  piece_id UUID NOT NULL REFERENCES pieces(id) ON DELETE RESTRICT,
  photo_key TEXT NOT NULL,
  alt_text TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_piece_photos_piece_order
  ON piece_photos (piece_id, sort_order ASC, created_at ASC);

-- 6. hero_slides
CREATE TABLE IF NOT EXISTS hero_slides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  image_key TEXT NOT NULL,
  mobile_image_key TEXT,
  headline TEXT NOT NULL,
  subheadline TEXT,
  cta_label TEXT,
  link_type TEXT NOT NULL DEFAULT 'none' CHECK (link_type IN ('none', 'category', 'piece', 'new_arrivals', 'url')),
  link_value TEXT,
  placement TEXT NOT NULL DEFAULT 'homepage',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_hero_slides_schedule CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at),
  CONSTRAINT hero_slides_placement_check CHECK (length(trim(placement)) > 0 AND length(placement) <= 100)
);

CREATE INDEX IF NOT EXISTS idx_hero_slides_active_order
  ON hero_slides (is_active, sort_order ASC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_hero_slides_placement_active_order
  ON hero_slides (placement, is_active, sort_order, created_at);

-- 7. customers
CREATE TABLE IF NOT EXISTS customers (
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

CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_phone_active_unique ON customers (phone) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_customers_full_name_trgm ON customers USING gin (full_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_customers_phone_trgm ON customers USING gin (phone gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_customers_not_archived ON customers (created_at DESC) WHERE archived_at IS NULL;

-- 8. bookings
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_no TEXT NOT NULL UNIQUE DEFAULT ('BK-' || lpad(nextval('booking_no_seq')::text, 4, '0')),
  idempotency_key TEXT NULL,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL DEFAULT 'rent' CHECK (kind IN ('rent', 'sale', 'mixed')),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'active', 'returned', 'completed', 'cancelled')),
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
    (status = 'completed' AND picked_up_at IS NULL     AND returned_at IS NULL     AND cancelled_at IS NULL) OR
    (status = 'cancelled' AND cancelled_at IS NOT NULL AND picked_up_at IS NULL     AND returned_at IS NULL)
  ),
  CONSTRAINT chk_bookings_kind_status CHECK (
    (kind = 'sale' AND status IN ('completed', 'cancelled')) OR
    (kind IN ('rent', 'mixed') AND status IN ('reserved', 'active', 'returned', 'cancelled'))
  )
);

CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status_due_date ON bookings (status, due_date);
CREATE INDEX IF NOT EXISTS idx_bookings_kind_created_at ON bookings (kind, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency_key ON bookings (idempotency_key) WHERE idempotency_key IS NOT NULL;

-- 9. booking_items
CREATE TABLE IF NOT EXISTS booking_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
  piece_id UUID NOT NULL REFERENCES pieces(id) ON DELETE RESTRICT,
  item_kind TEXT NOT NULL DEFAULT 'rent' CHECK (item_kind IN ('rent', 'sale')),
  rent_price NUMERIC(10, 2) NOT NULL CHECK (rent_price >= 0),
  status TEXT NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'picked_up', 'returned', 'sold', 'cancelled')),
  rent_date DATE NOT NULL,
  due_date DATE NOT NULL,
  period DATERANGE GENERATED ALWAYS AS (daterange(rent_date, due_date, '[]')) STORED,
  condition_on_return TEXT,
  damage_note TEXT,
  damage_charge NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (damage_charge >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_booking_items_dates CHECK (due_date >= rent_date),
  CONSTRAINT uq_booking_items_booking_piece UNIQUE (booking_id, piece_id)
);

CREATE INDEX IF NOT EXISTS idx_booking_items_piece_id ON booking_items (piece_id);
CREATE INDEX IF NOT EXISTS idx_booking_items_piece_period_open
  ON booking_items USING gist (piece_id, period)
  WHERE status IN ('reserved', 'picked_up');

-- 10. payments (append-only ledger)
CREATE TABLE IF NOT EXISTS payments (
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

CREATE INDEX IF NOT EXISTS idx_payments_booking_id ON payments (booking_id);

-- 11. invoices
CREATE TABLE IF NOT EXISTS invoices (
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

-- 12. online_orders (customer UPI/QR purchase submissions)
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

-- 13. enquiries
CREATE TABLE IF NOT EXISTS enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),
  message TEXT CHECK (message IS NULL OR char_length(message) <= 500),
  piece_id UUID REFERENCES pieces(id) ON DELETE RESTRICT,
  source TEXT NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'callback_request')),
  intent TEXT CHECK (intent IS NULL OR intent IN ('buy', 'rent', 'general')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enquiries_status_created_at
  ON enquiries (status, created_at DESC);

-- 13. reviews (moderated public customer reviews)
CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT NOT NULL CHECK (char_length(btrim(customer_name)) BETWEEN 2 AND 80),
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT NOT NULL CHECK (char_length(btrim(review_text)) BETWEEN 10 AND 1000),
  contact_info TEXT CHECK (contact_info IS NULL OR char_length(btrim(contact_info)) <= 120),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  moderated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_status_created_at
  ON reviews (status, created_at DESC);

-- 14. audit_log
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log (entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_occurred_at ON audit_log (occurred_at DESC);

-- Triggers
DROP TRIGGER IF EXISTS trg_shop_settings_updated_at ON shop_settings;
CREATE TRIGGER trg_shop_settings_updated_at BEFORE UPDATE ON shop_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON site_settings;
CREATE TRIGGER trg_site_settings_updated_at BEFORE UPDATE ON site_settings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_categories_updated_at ON categories;
CREATE TRIGGER trg_categories_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_categories_ensure_slug ON categories;
CREATE TRIGGER trg_categories_ensure_slug BEFORE INSERT ON categories FOR EACH ROW EXECUTE FUNCTION ensure_category_slug();

DROP TRIGGER IF EXISTS trg_pieces_updated_at ON pieces;
CREATE TRIGGER trg_pieces_updated_at BEFORE UPDATE ON pieces FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_pieces_ensure_slug ON pieces;
CREATE TRIGGER trg_pieces_ensure_slug BEFORE INSERT ON pieces FOR EACH ROW EXECUTE FUNCTION ensure_piece_slug();

DROP TRIGGER IF EXISTS trg_piece_photos_updated_at ON piece_photos;
CREATE TRIGGER trg_piece_photos_updated_at BEFORE UPDATE ON piece_photos FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_piece_photos_sync_cover ON piece_photos;
CREATE TRIGGER trg_piece_photos_sync_cover AFTER INSERT OR UPDATE OR DELETE ON piece_photos FOR EACH ROW EXECUTE FUNCTION sync_piece_cover_photo_key();

DROP TRIGGER IF EXISTS trg_hero_slides_updated_at ON hero_slides;
CREATE TRIGGER trg_hero_slides_updated_at BEFORE UPDATE ON hero_slides FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_customers_updated_at ON customers;
CREATE TRIGGER trg_customers_updated_at BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON bookings;
CREATE TRIGGER trg_bookings_updated_at BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_booking_items_updated_at ON booking_items;
CREATE TRIGGER trg_booking_items_updated_at BEFORE UPDATE ON booking_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_payments_updated_at ON payments;
CREATE TRIGGER trg_payments_updated_at BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON invoices;
CREATE TRIGGER trg_invoices_updated_at BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_online_orders_updated_at ON online_orders;
CREATE TRIGGER trg_online_orders_updated_at BEFORE UPDATE ON online_orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_enquiries_updated_at ON enquiries;
CREATE TRIGGER trg_enquiries_updated_at BEFORE UPDATE ON enquiries FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_reviews_updated_at ON reviews;
CREATE TRIGGER trg_reviews_updated_at BEFORE UPDATE ON reviews FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_sync_item_dates ON bookings;
CREATE TRIGGER trg_bookings_sync_item_dates AFTER UPDATE OF rent_date, due_date ON bookings FOR EACH ROW EXECUTE FUNCTION sync_booking_items_dates();

-- 14. VIEW booking_financials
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

-- 14. rate_limits (shared serverless rate limiting; keys store HMAC-SHA256 hashes only)
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  reset_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_reset_at ON rate_limits (reset_at);

-- Mark migrations as applied on fresh installs so `npm run db:migrate` is a no-op
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations (version)
VALUES
  ('001_baseline'),
  ('002_schema_v2'),
  ('003_public_catalogue'),
  ('004_rate_limits'),
  ('005_buy_and_rent'),
  ('006_categories_showcase'),
  ('007_customer_reviews'),
  ('008_piece_sizes'),
  ('009_category_cover_images'),
  ('010_update_contact_phone'),
  ('011_inventory_delete_and_dual_availability'),
  ('012_qr_checkout_and_size_availability'),
  ('013_hero_slide_placement'),
  ('014_global_page_hero_banners'),
  ('015_mixed_bills_and_idempotency')
ON CONFLICT (version) DO NOTHING;
