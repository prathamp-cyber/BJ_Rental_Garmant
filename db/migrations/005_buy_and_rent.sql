-- 005_buy_and_rent.sql
-- Restore first-class rental + buy support across pieces, bookings, booking_items,
-- enquiries, and site_settings cleanly and idempotently.

-- 1. pieces: add nullable sale_price, allow nullable rent_price, default listing_type = 'both'
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS sale_price NUMERIC(10, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pieces'::regclass
      AND conname = 'chk_pieces_sale_price_nonneg'
  ) THEN
    ALTER TABLE pieces
      ADD CONSTRAINT chk_pieces_sale_price_nonneg CHECK (sale_price >= 0);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'pieces'
      AND column_name = 'rent_price'
      AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE pieces ALTER COLUMN rent_price DROP NOT NULL;
  END IF;
END $$;

ALTER TABLE pieces ALTER COLUMN listing_type SET DEFAULT 'both';
UPDATE pieces SET listing_type = 'both' WHERE archived_at IS NULL;

-- 2. bookings: add kind ('rent'|'sale'), allow status 'completed', enforce kind/status consistency
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'rent';

DO $$
DECLARE
  r RECORD;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'bookings'::regclass
      AND conname = 'chk_bookings_kind'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT chk_bookings_kind CHECK (kind IN ('rent', 'sale'));
  END IF;

  -- Replace any prior status check constraint (anonymous or named) so 'completed' is permitted
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'bookings'::regclass
      AND contype = 'c'
      AND conname <> 'chk_bookings_status_timestamps'
      AND conname <> 'chk_bookings_kind_status'
      AND conname <> 'chk_bookings_kind'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
      AND pg_get_constraintdef(oid) ILIKE '%reserved%'
  LOOP
    EXECUTE format('ALTER TABLE bookings DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_status CHECK (status IN ('reserved', 'active', 'returned', 'completed', 'cancelled'));

  ALTER TABLE bookings DROP CONSTRAINT IF EXISTS chk_bookings_status_timestamps;
  ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_status_timestamps CHECK (
      (status = 'reserved'  AND picked_up_at IS NULL     AND returned_at IS NULL     AND cancelled_at IS NULL) OR
      (status = 'active'    AND picked_up_at IS NOT NULL AND returned_at IS NULL     AND cancelled_at IS NULL) OR
      (status = 'returned'  AND returned_at IS NOT NULL  AND cancelled_at IS NULL) OR
      (status = 'completed' AND picked_up_at IS NULL     AND returned_at IS NULL     AND cancelled_at IS NULL) OR
      (status = 'cancelled' AND cancelled_at IS NOT NULL AND picked_up_at IS NULL     AND returned_at IS NULL)
    );

  ALTER TABLE bookings DROP CONSTRAINT IF EXISTS chk_bookings_kind_status;
  ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_kind_status CHECK (
      (kind = 'sale' AND status IN ('completed', 'cancelled')) OR
      (kind = 'rent' AND status IN ('reserved', 'active', 'returned', 'cancelled'))
    );
END $$;

CREATE INDEX IF NOT EXISTS idx_bookings_kind_created_at ON bookings (kind, created_at DESC);

-- 3. booking_items: allow status 'sold' while preserving excl_booking_items_piece_period unchanged
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'booking_items'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%picked_up%'
  LOOP
    EXECUTE format('ALTER TABLE booking_items DROP CONSTRAINT %I', r.conname);
  END LOOP;

  ALTER TABLE booking_items
    ADD CONSTRAINT chk_booking_items_status CHECK (status IN ('reserved', 'picked_up', 'returned', 'sold', 'cancelled'));
END $$;

-- 4. enquiries: add nullable intent ('buy'|'rent'|'general')
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS intent TEXT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'enquiries'::regclass
      AND conname = 'chk_enquiries_intent'
  ) THEN
    ALTER TABLE enquiries
      ADD CONSTRAINT chk_enquiries_intent CHECK (intent IS NULL OR intent IN ('buy', 'rent', 'general'));
  END IF;
END $$;

-- 5. site_settings: add show_prices_publicly BOOLEAN NOT NULL DEFAULT false
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS show_prices_publicly BOOLEAN NOT NULL DEFAULT false;
