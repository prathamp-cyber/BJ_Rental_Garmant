-- 011_inventory_delete_and_dual_availability.sql
-- Add independent Rent/Sale availability flags, optional sale discount, and stock quantity
-- while preserving all existing product IDs, listing_type compatibility, and transaction history.

ALTER TABLE pieces ADD COLUMN IF NOT EXISTS available_for_rent BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS available_for_sale BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS sale_discount NUMERIC(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS stock_quantity INTEGER NOT NULL DEFAULT 1;

-- Convert existing Rent-only, Sell-only, and Both products into independent availability flags
UPDATE pieces
SET
  available_for_rent = (listing_type IN ('rent', 'both')),
  available_for_sale = (listing_type IN ('sale', 'both')),
  stock_quantity = CASE
    WHEN is_sold_out THEN 0
    ELSE GREATEST(1, COALESCE(stock_quantity, 1))
  END;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pieces'::regclass
      AND conname = 'chk_pieces_sale_discount_nonneg'
  ) THEN
    ALTER TABLE pieces
      ADD CONSTRAINT chk_pieces_sale_discount_nonneg CHECK (sale_discount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pieces'::regclass
      AND conname = 'chk_pieces_stock_quantity_nonneg'
  ) THEN
    ALTER TABLE pieces
      ADD CONSTRAINT chk_pieces_stock_quantity_nonneg CHECK (stock_quantity >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pieces'::regclass
      AND conname = 'chk_pieces_availability'
  ) THEN
    ALTER TABLE pieces
      ADD CONSTRAINT chk_pieces_availability CHECK (available_for_rent OR available_for_sale);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pieces_availability
  ON pieces (available_for_rent, available_for_sale)
  WHERE archived_at IS NULL;

-- Replace single-unit GIST exclusion constraint with GIST index so multi-unit stock_quantity > 1
-- can be allocated transactionally via FOR UPDATE piece locks in bookings routes.
ALTER TABLE booking_items DROP CONSTRAINT IF EXISTS excl_booking_items_piece_period;

CREATE INDEX IF NOT EXISTS idx_booking_items_piece_period_open
  ON booking_items USING gist (piece_id, period)
  WHERE status IN ('reserved', 'picked_up');
