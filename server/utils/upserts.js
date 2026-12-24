import fs from 'node:fs'

const CATALOGUE_ENTRIES = JSON.parse(
  fs.readFileSync(new URL('../../config/catalogue.json', import.meta.url), 'utf8')
)
const CATALOGUE_BY_LOWER = new Map(
  CATALOGUE_ENTRIES.map((item) => [String(item.category || item.name).trim().toLowerCase(), item])
)

/**
 * Shared concurrency-safe PostgreSQL find-or-create helpers using existing unique indexes.
 */

export async function upsertCategoryByName(client, name, sortOrder = null) {
  const trimmed = String(name || '').trim()
  const canonical = CATALOGUE_BY_LOWER.get(trimmed.toLowerCase()) || null
  const finalName = canonical ? canonical.category : trimmed
  const finalSlug = canonical ? canonical.slug : null
  const finalSortOrder = canonical ? canonical.sort_order : sortOrder

  const insertedRes = await client.query(
    `INSERT INTO categories (name, slug, sort_order)
     VALUES (
       $1,
       $2,
       COALESCE($3::integer, COALESCE((SELECT MAX(sort_order) + 1 FROM categories), 1))
     )
     ON CONFLICT ((lower(btrim(name)))) DO NOTHING
     RETURNING id, name, slug, image_key, is_active, sort_order, created_at, updated_at`,
    [finalName, finalSlug, finalSortOrder]
  )
  if (insertedRes.rows.length > 0) {
    return { row: insertedRes.rows[0], created: true }
  }

  const existingRes = await client.query(
    `SELECT id, name, slug, image_key, is_active, sort_order, created_at, updated_at
     FROM categories
     WHERE lower(btrim(name)) = lower(btrim($1))`,
    [finalName]
  )
  return { row: existingRes.rows[0], created: false }
}

export async function upsertActiveCustomerByPhone(client, custInput, normalizedPhone) {
  const res = await client.query(
    `INSERT INTO customers (
       full_name, phone, alt_phone, address, city, id_proof_type, id_proof_last4, notes
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (phone) WHERE archived_at IS NULL
     DO UPDATE SET updated_at = now()
     RETURNING *, (xmax = 0) AS was_inserted`,
    [
      custInput.full_name,
      normalizedPhone,
      custInput.alt_phone ?? null,
      custInput.address ?? null,
      custInput.city ?? null,
      custInput.id_proof_type ?? null,
      custInput.id_proof_last4 ?? null,
      custInput.notes ?? null,
    ]
  )
  const row = res.rows[0]
  return { row, created: Boolean(row.was_inserted) }
}
