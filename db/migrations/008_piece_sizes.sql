-- 008_piece_sizes.sql
-- Add multi-size array column to pieces while keeping pieces.size for display & booking/invoice compatibility

ALTER TABLE pieces
  ADD COLUMN IF NOT EXISTS available_sizes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS idx_pieces_available_sizes_gin
  ON pieces USING gin (available_sizes);

-- Backfill available_sizes cleanly from existing pieces.size values (normalize 'Free size' -> 'Free Size')
UPDATE pieces
SET
  available_sizes = COALESCE((
    SELECT ARRAY_AGG(norm_val)
    FROM (
      SELECT DISTINCT
        CASE
          WHEN lower(btrim(tok)) IN ('free', 'free size', 'freesize', 'one size') THEN 'Free Size'
          WHEN upper(btrim(tok)) IN ('XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL') THEN upper(btrim(tok))
          ELSE regexp_replace(btrim(tok), '\s+', ' ', 'g')
        END AS norm_val
      FROM unnest(string_to_array(COALESCE(pieces.size, ''), ',')) AS tok
      WHERE btrim(tok) <> ''
        AND lower(btrim(tok)) NOT IN ('none', 'n/a', 'na', '-')
    ) sub
  ), ARRAY[]::TEXT[]),
  size = COALESCE((
    SELECT string_agg(norm_val, ', ')
    FROM (
      SELECT DISTINCT
        CASE
          WHEN lower(btrim(tok)) IN ('free', 'free size', 'freesize', 'one size') THEN 'Free Size'
          WHEN upper(btrim(tok)) IN ('XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL') THEN upper(btrim(tok))
          ELSE regexp_replace(btrim(tok), '\s+', ' ', 'g')
        END AS norm_val
      FROM unnest(string_to_array(COALESCE(pieces.size, ''), ',')) AS tok
      WHERE btrim(tok) <> ''
        AND lower(btrim(tok)) NOT IN ('none', 'n/a', 'na', '-')
    ) sub
  ), '')
WHERE COALESCE(array_length(available_sizes, 1), 0) = 0
  AND btrim(COALESCE(size, '')) <> '';
