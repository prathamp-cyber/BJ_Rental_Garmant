/**
 * Maintainable category-to-complementary-category slug map for "Complete the Look".
 * Keys and values correspond to `categories.slug` in PostgreSQL.
 */
export const COMPLEMENTARY_CATEGORY_MAP = {
  sherwani: ['safa', 'kalgi', 'mala', 'brooch', 'mojdi', 'accessories'],
  'indo-western': ['brooch', 'mala', 'mojdi', 'safa', 'kalgi', 'accessories'],
  jodhpuri: ['brooch', 'tie', 'bow-tie', 'mojdi', 'accessories'],
  blazer: ['bow-tie', 'tie', 'brooch', 'accessories'],
  'kurta-set': ['mojdi', 'mala', 'safa', 'waistcoat', 'accessories'],
  waistcoat: ['kurta-set', 'brooch', 'tie', 'bow-tie', 'mojdi', 'accessories'],
  safa: ['kalgi', 'mala', 'brooch', 'sherwani', 'mojdi'],
  kalgi: ['safa', 'mala', 'brooch', 'sherwani'],
  mala: ['safa', 'kalgi', 'brooch', 'sherwani', 'kurta-set'],
  brooch: ['sherwani', 'jodhpuri', 'blazer', 'safa', 'kalgi'],
  mojdi: ['sherwani', 'jodhpuri', 'kurta-set', 'indo-western', 'safa'],
  tie: ['blazer', 'jodhpuri', 'brooch', 'accessories'],
  'bow-tie': ['blazer', 'jodhpuri', 'brooch', 'accessories'],
  accessories: ['sherwani', 'jodhpuri', 'blazer', 'kurta-set'],
}

const DEFAULT_ACCESSORY_SLUGS = ['safa', 'kalgi', 'mala', 'brooch', 'mojdi', 'bow-tie', 'tie', 'accessories']

export const RELATED_CATEGORY_MAP = {
  sherwani: ['indo-western', 'jodhpuri', 'kurta-set', 'blazer', 'waistcoat'],
  'indo-western': ['sherwani', 'jodhpuri', 'blazer', 'kurta-set', 'waistcoat'],
  jodhpuri: ['sherwani', 'indo-western', 'blazer', 'kurta-set', 'waistcoat'],
  blazer: ['jodhpuri', 'indo-western', 'waistcoat', 'sherwani', 'kurta-set'],
  'kurta-set': ['waistcoat', 'indo-western', 'jodhpuri', 'sherwani'],
  waistcoat: ['kurta-set', 'blazer', 'jodhpuri', 'indo-western'],
  safa: ['kalgi', 'mala', 'brooch', 'accessories'],
  kalgi: ['safa', 'brooch', 'mala', 'accessories'],
  mala: ['safa', 'kalgi', 'brooch', 'accessories'],
  brooch: ['kalgi', 'safa', 'mala', 'tie', 'bow-tie', 'accessories'],
  mojdi: ['safa', 'mala', 'brooch', 'accessories'],
  tie: ['bow-tie', 'brooch', 'accessories', 'blazer'],
  'bow-tie': ['tie', 'brooch', 'accessories', 'blazer'],
  accessories: ['brooch', 'kalgi', 'mala', 'safa', 'tie', 'bow-tie', 'mojdi'],
}

export function getRelatedCategorySlugs(categorySlug = '') {
  const normalized = String(categorySlug || '').trim().toLowerCase()
  return RELATED_CATEGORY_MAP[normalized] || []
}

export function getComplementaryCategorySlugs(categorySlug = '') {
  const normalized = String(categorySlug || '').trim().toLowerCase()
  if (normalized && COMPLEMENTARY_CATEGORY_MAP[normalized]) {
    return COMPLEMENTARY_CATEGORY_MAP[normalized]
  }
  return DEFAULT_ACCESSORY_SLUGS.filter((slug) => slug !== normalized)
}
