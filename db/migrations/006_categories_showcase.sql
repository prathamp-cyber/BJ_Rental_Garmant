-- Migration 006: Categories Showcase Support (image_key, is_active, and 7 main categories)

ALTER TABLE categories ADD COLUMN IF NOT EXISTS image_key TEXT;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_categories_active_order
  ON categories (is_active, sort_order ASC, name ASC);

-- Idempotently ensure the 7 main accessory categories exist without altering existing category IDs or products
INSERT INTO categories (name, slug, sort_order, is_active)
SELECT v.name, v.slug, v.sort_order, true
FROM (
  VALUES
    ('Bow Tie', 'bow-tie', 1),
    ('Tie', 'tie', 2),
    ('Mojdi', 'mojdi', 3),
    ('Mala', 'mala', 4),
    ('Safa', 'safa', 5),
    ('Brooch', 'brooch', 6),
    ('Kalgi', 'kalgi', 7)
) AS v(name, slug, sort_order)
WHERE NOT EXISTS (
  SELECT 1
  FROM categories c
  WHERE lower(btrim(c.name)) = lower(btrim(v.name))
     OR c.slug = v.slug
);
