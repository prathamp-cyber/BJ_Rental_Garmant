ALTER TABLE hero_slides
  DROP CONSTRAINT IF EXISTS hero_slides_placement_check;

ALTER TABLE hero_slides
  ADD CONSTRAINT hero_slides_placement_check
  CHECK (length(trim(placement)) > 0 AND length(placement) <= 100);
