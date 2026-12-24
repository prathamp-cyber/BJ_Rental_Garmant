-- Migration 003: Public Catalogue (pieces publishing fields, piece_photos, hero_slides, site_settings, enquiries)

-- 1. Helper for generating URL-safe ASCII slugs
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

-- 2. Add slug to categories & backfill
ALTER TABLE categories ADD COLUMN IF NOT EXISTS slug TEXT;

WITH base_slugs AS (
  SELECT
    id,
    slugify_ascii(name) AS base_slug,
    ROW_NUMBER() OVER (PARTITION BY slugify_ascii(name) ORDER BY sort_order ASC, created_at ASC, id ASC) AS rn
  FROM categories
)
UPDATE categories c
SET slug = CASE
  WHEN bs.rn = 1 THEN bs.base_slug
  ELSE bs.base_slug || '-' || bs.rn::text
END
FROM base_slugs bs
WHERE c.id = bs.id AND (c.slug IS NULL OR btrim(c.slug) = '');

ALTER TABLE categories ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_slug ON categories (slug);

DROP TRIGGER IF EXISTS trg_categories_ensure_slug ON categories;
CREATE TRIGGER trg_categories_ensure_slug
  BEFORE INSERT ON categories
  FOR EACH ROW EXECUTE FUNCTION ensure_category_slug();

-- 3. Add public catalogue columns to pieces & backfill slugs
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS listing_type TEXT NOT NULL DEFAULT 'rent' CHECK (listing_type IN ('rent', 'sale', 'both'));
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS is_sold_out BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS public_description TEXT;
ALTER TABLE pieces ADD COLUMN IF NOT EXISTS display_order INTEGER NOT NULL DEFAULT 0;

UPDATE pieces
SET slug = slugify_ascii(name) || '-' || substr(replace(id::text, '-', ''), 1, 6)
WHERE slug IS NULL OR btrim(slug) = '';

ALTER TABLE pieces ALTER COLUMN slug SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_pieces_slug ON pieces (slug);
CREATE INDEX IF NOT EXISTS idx_pieces_public_listing
  ON pieces (is_published, display_order ASC, published_at DESC)
  WHERE archived_at IS NULL AND is_published = true;
CREATE INDEX IF NOT EXISTS idx_pieces_public_featured
  ON pieces (is_featured, published_at DESC)
  WHERE archived_at IS NULL AND is_published = true AND is_featured = true;

DROP TRIGGER IF EXISTS trg_pieces_ensure_slug ON pieces;
CREATE TRIGGER trg_pieces_ensure_slug
  BEFORE INSERT ON pieces
  FOR EACH ROW EXECUTE FUNCTION ensure_piece_slug();

-- 4. piece_photos (single source of truth for piece images)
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

DROP TRIGGER IF EXISTS trg_piece_photos_updated_at ON piece_photos;
CREATE TRIGGER trg_piece_photos_updated_at
  BEFORE UPDATE ON piece_photos
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Migrate existing pieces.photo_key into piece_photos as sort_order 0
INSERT INTO piece_photos (piece_id, photo_key, alt_text, sort_order)
SELECT p.id, p.photo_key, p.name, 0
FROM pieces p
WHERE p.photo_key IS NOT NULL
  AND btrim(p.photo_key) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM piece_photos pp WHERE pp.piece_id = p.id AND pp.photo_key = p.photo_key
  );

-- Keep pieces.photo_key synced with the primary (lowest sort_order) row in piece_photos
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

DROP TRIGGER IF EXISTS trg_piece_photos_sync_cover ON piece_photos;
CREATE TRIGGER trg_piece_photos_sync_cover
  AFTER INSERT OR UPDATE OR DELETE ON piece_photos
  FOR EACH ROW EXECUTE FUNCTION sync_piece_cover_photo_key();

-- 5. hero_slides
CREATE TABLE IF NOT EXISTS hero_slides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  image_key TEXT NOT NULL,
  mobile_image_key TEXT,
  headline TEXT NOT NULL,
  subheadline TEXT,
  cta_label TEXT,
  link_type TEXT NOT NULL DEFAULT 'none' CHECK (link_type IN ('none', 'category', 'piece', 'new_arrivals', 'url')),
  link_value TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_hero_slides_schedule CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS idx_hero_slides_active_order
  ON hero_slides (is_active, sort_order ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_hero_slides_updated_at ON hero_slides;
CREATE TRIGGER trg_hero_slides_updated_at
  BEFORE UPDATE ON hero_slides
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 6. site_settings (single-row enforced)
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

DROP TRIGGER IF EXISTS trg_site_settings_updated_at ON site_settings;
CREATE TRIGGER trg_site_settings_updated_at
  BEFORE UPDATE ON site_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 7. enquiries
CREATE TABLE IF NOT EXISTS enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  phone TEXT NOT NULL CHECK (phone ~ '^[6-9][0-9]{9}$'),
  message TEXT CHECK (message IS NULL OR char_length(message) <= 500),
  piece_id UUID REFERENCES pieces(id) ON DELETE RESTRICT,
  source TEXT NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'callback_request')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_enquiries_status_created_at
  ON enquiries (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_enquiries_updated_at ON enquiries;
CREATE TRIGGER trg_enquiries_updated_at
  BEFORE UPDATE ON enquiries
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
