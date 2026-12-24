-- 015_mixed_bills_and_idempotency.sql
-- Supports mixed (Rent + Buy) bills in one transaction and idempotent bill submission.

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency_key
  ON bookings (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'bookings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%kind%'
      AND conname <> 'chk_bookings_kind_status'
  LOOP
    EXECUTE format('ALTER TABLE bookings DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
END $$;

ALTER TABLE bookings
  ADD CONSTRAINT chk_bookings_kind CHECK (kind IN ('rent', 'sale', 'mixed'));

ALTER TABLE bookings
  DROP CONSTRAINT IF EXISTS chk_bookings_kind_status;

ALTER TABLE bookings
  ADD CONSTRAINT chk_bookings_kind_status CHECK (
    (kind = 'sale' AND status IN ('completed', 'cancelled')) OR
    (kind IN ('rent', 'mixed') AND status IN ('reserved', 'active', 'returned', 'cancelled'))
  );

ALTER TABLE booking_items
  ADD COLUMN IF NOT EXISTS item_kind TEXT;

UPDATE booking_items bi
SET item_kind = CASE
  WHEN bi.status = 'sold' OR b.kind = 'sale' THEN 'sale'
  ELSE 'rent'
END
FROM bookings b
WHERE bi.booking_id = b.id
  AND bi.item_kind IS NULL;

UPDATE booking_items
SET item_kind = CASE WHEN status = 'sold' THEN 'sale' ELSE 'rent' END
WHERE item_kind IS NULL;

ALTER TABLE booking_items
  ALTER COLUMN item_kind SET DEFAULT 'rent',
  ALTER COLUMN item_kind SET NOT NULL;

ALTER TABLE booking_items
  DROP CONSTRAINT IF EXISTS chk_booking_items_item_kind;

ALTER TABLE booking_items
  ADD CONSTRAINT chk_booking_items_item_kind CHECK (item_kind IN ('rent', 'sale'));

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
