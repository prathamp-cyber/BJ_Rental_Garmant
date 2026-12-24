import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { assertUuid, extractPhotoKey, formatCategory } from '../utils/serializers.js'
import { upsertCategoryByName } from '../utils/upserts.js'

const router = Router()

const CATEGORY_SELECT_SQL = `
  SELECT
    c.id,
    c.name,
    c.slug,
    c.image_key,
    c.is_active,
    c.sort_order,
    c.created_at,
    c.updated_at,
    COUNT(p.id) FILTER (WHERE p.archived_at IS NULL)::int AS product_count
  FROM categories c
  LEFT JOIN pieces p ON p.category_id = c.id
`

const slugSchema = z
  .string()
  .trim()
  .min(1, 'Slug is required')
  .max(90, 'Slug is too long')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase letters, numbers, and hyphens only')

const optionalImageSchema = z.string().trim().max(500).nullable().optional()

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(120),
  slug: slugSchema.optional(),
  image_key: optionalImageSchema,
  image_url: optionalImageSchema,
  is_active: z.boolean().optional().default(true),
  sort_order: z.coerce.number().int().min(0).optional(),
})

const updateCategorySchema = z
  .object({
    name: z.string().trim().min(1, 'Category name is required').max(120).optional(),
    slug: slugSchema.optional(),
    image_key: optionalImageSchema,
    image_url: optionalImageSchema,
    is_active: z.boolean().optional(),
    sort_order: z.coerce.number().int().min(0).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

const reorderSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'ids array cannot be empty').max(200),
})

function normalizeCategoryImageKey(input) {
  if (input === undefined) return undefined
  if (input === null || String(input).trim() === '') return null
  const trimmed = String(input).trim()
  const extracted = extractPhotoKey(trimmed)
  const key = extracted.photo_key || (trimmed.startsWith('/') ? trimmed : null)
  if (!key) {
    throw new AppError(400, 'Category image must be a valid image path or URL')
  }
  return key
}

function slugifyName(name) {
  const cleaned = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)
  return cleaned || 'category'
}

async function fetchCategoryById(clientOrQuery, id) {
  const runner =
    typeof clientOrQuery === 'function'
      ? clientOrQuery
      : (sql, params) => clientOrQuery.query(sql, params)
  const res = await runner(
    `${CATEGORY_SELECT_SQL}
     WHERE c.id = $1
     GROUP BY c.id`,
    [id]
  )
  return res.rows[0] || null
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const result = await query(
      `${CATEGORY_SELECT_SQL}
       GROUP BY c.id
       ORDER BY c.sort_order ASC, c.name ASC`
    )
    return res.status(200).json({ data: result.rows.map(formatCategory) })
  })
)

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createCategorySchema.parse(req.body)
    const rawImage = payload.image_key !== undefined ? payload.image_key : payload.image_url
    const imageKey = normalizeCategoryImageKey(rawImage)

    const { category, created } = await withTransaction(async (client) => {
      if (payload.slug || imageKey !== undefined || payload.is_active !== undefined) {
        const existingByName = await client.query(
          `SELECT id FROM categories WHERE lower(btrim(name)) = lower(btrim($1))`,
          [payload.name]
        )
        if (existingByName.rows.length > 0) {
          throw new AppError(409, `A category named "${payload.name}" already exists`)
        }

        const candidateSlug = payload.slug || slugifyName(payload.name)
        const existingBySlug = await client.query(`SELECT id FROM categories WHERE slug = $1`, [
          candidateSlug,
        ])
        if (existingBySlug.rows.length > 0) {
          throw new AppError(409, `Slug "${candidateSlug}" is already used by another category`)
        }

        let sortOrder = payload.sort_order
        if (sortOrder === undefined) {
          const maxRes = await client.query(
            `SELECT COALESCE(MAX(sort_order) + 1, 1) AS next_order FROM categories`
          )
          sortOrder = Number(maxRes.rows[0]?.next_order ?? 1)
        }

        const insertRes = await client.query(
          `INSERT INTO categories (name, slug, image_key, is_active, sort_order)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [payload.name, candidateSlug, imageKey ?? null, payload.is_active, sortOrder]
        )
        const fullRow = await fetchCategoryById(client, insertRes.rows[0].id)
        const cat = formatCategory(fullRow)

        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: 'create',
          entity: 'category',
          entityId: cat.id,
          details: { name: cat.name, slug: cat.slug, sort_order: cat.sort_order },
        })
        return { category: cat, created: true }
      }

      const { row, created: wasInserted } = await upsertCategoryByName(
        client,
        payload.name,
        payload.sort_order ?? 0
      )
      const fullRow = await fetchCategoryById(client, row.id)
      const cat = formatCategory(fullRow || row)

      if (wasInserted) {
        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: 'create',
          entity: 'category',
          entityId: cat.id,
          details: { name: cat.name, sort_order: cat.sort_order },
        })
      }

      return { category: cat, created: wasInserted }
    })

    return res.status(created ? 201 : 200).json({ data: category })
  })
)

router.put(
  '/order',
  asyncHandler(async (req, res) => {
    const { ids } = reorderSchema.parse(req.body)
    const uniqueIds = [...new Set(ids)]
    if (uniqueIds.length !== ids.length) {
      throw new AppError(400, 'Duplicate category IDs are not allowed')
    }

    const ordered = await withTransaction(async (client) => {
      const existingRes = await client.query(
        `SELECT id FROM categories WHERE id = ANY($1::uuid[]) FOR UPDATE`,
        [uniqueIds]
      )
      if (existingRes.rows.length !== uniqueIds.length) {
        throw new AppError(404, 'One or more categories were not found')
      }

      for (let i = 0; i < uniqueIds.length; i += 1) {
        await client.query(`UPDATE categories SET sort_order = $1 WHERE id = $2`, [
          i + 1,
          uniqueIds[i],
        ])
      }

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'reorder',
        entity: 'category',
        entityId: uniqueIds[0],
        details: { order: uniqueIds },
      })

      const listRes = await client.query(
        `${CATEGORY_SELECT_SQL}
         GROUP BY c.id
         ORDER BY c.sort_order ASC, c.name ASC`
      )
      return listRes.rows.map(formatCategory)
    })

    return res.status(200).json({ data: ordered })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'category id')
    const payload = updateCategorySchema.parse(req.body)

    const rawImage = payload.image_key !== undefined ? payload.image_key : payload.image_url
    const normalizedImageKey = normalizeCategoryImageKey(rawImage)

    const updated = await withTransaction(async (client) => {
      const current = await fetchCategoryById(client, id)
      if (!current) {
        throw new AppError(404, 'Category not found')
      }

      if (payload.name !== undefined) {
        const dupName = await client.query(
          `SELECT id FROM categories WHERE lower(btrim(name)) = lower(btrim($1)) AND id <> $2`,
          [payload.name, id]
        )
        if (dupName.rows.length > 0) {
          throw new AppError(409, `A category named "${payload.name}" already exists`)
        }
      }

      if (payload.slug !== undefined) {
        const dupSlug = await client.query(
          `SELECT id FROM categories WHERE slug = $1 AND id <> $2`,
          [payload.slug, id]
        )
        if (dupSlug.rows.length > 0) {
          throw new AppError(409, `Slug "${payload.slug}" is already used by another category`)
        }
      }

      const fields = []
      const values = []

      const pushField = (col, val) => {
        values.push(val)
        fields.push(`${col} = $${values.length}`)
      }

      if (payload.name !== undefined) pushField('name', payload.name)
      if (payload.slug !== undefined) pushField('slug', payload.slug)
      if (normalizedImageKey !== undefined) pushField('image_key', normalizedImageKey)
      if (payload.is_active !== undefined) pushField('is_active', payload.is_active)
      if (payload.sort_order !== undefined) pushField('sort_order', payload.sort_order)

      values.push(id)
      await client.query(
        `UPDATE categories
         SET ${fields.join(', ')}
         WHERE id = $${values.length}`,
        values
      )

      const fullRow = await fetchCategoryById(client, id)
      const cat = formatCategory(fullRow)

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'category',
        entityId: cat.id,
        details: {
          name: cat.name,
          slug: cat.slug,
          is_active: cat.is_active,
          sort_order: cat.sort_order,
          has_image: Boolean(cat.image_key),
        },
      })

      return cat
    })

    return res.status(200).json({ data: updated })
  })
)

export default router
