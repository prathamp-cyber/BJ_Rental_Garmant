ALTER TABLE hero_slides
  ADD COLUMN IF NOT EXISTS placement TEXT NOT NULL DEFAULT 'homepage';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'hero_slides_placement_check'
  ) THEN
    ALTER TABLE hero_slides
      ADD CONSTRAINT hero_slides_placement_check
      CHECK (placement IN ('homepage', 'collections'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_hero_slides_placement_active_order
  ON hero_slides (placement, is_active, sort_order, created_at);
