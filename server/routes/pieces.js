import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import {
  assertUuid,
  escapeLikePattern,
  extractPhotoKey,
  formatPiece,
  isValidIsoDate,
} from '../utils/serializers.js'
import { resolvePieceSizeFields } from '../utils/sizes.js'
import { upsertCategoryByName } from '../utils/upserts.js'
import { PIECE_AVAILABLE_SQL } from '../utils/metrics.js'
import { deleteUnreferencedImageKitKeys } from './uploads.js'

const router = Router()

const OPERATIONAL_STATUSES = ['active', 'in_cleaning', 'maintenance']
const LEGACY_AND_V2_STATUSES = ['available', 'rented', 'in_cleaning', 'maintenance', 'active']
const LISTING_TYPES = ['rent', 'sale', 'both']

const DERIVED_STATUS_SQL = `
  CASE
    WHEN (
      SELECT COUNT(*)::int FROM booking_items bi
      WHERE bi.piece_id = p.id AND bi.status = 'picked_up'
    ) >= GREATEST(1, p.stock_quantity) THEN 'rented'
    WHEN p.operational_status = 'in_cleaning' THEN 'in_cleaning'
    WHEN p.operational_status = 'maintenance' THEN 'maintenance'
    ELSE 'available'
  END
`

const PIECE_SELECT_SQL = `
  p.id,
  p.sku,
  p.slug,
  p.name,
  p.category_id,
  c.name AS category_name,
  c.slug AS category_slug,
  p.size,
  p.available_sizes,
  p.size_availability,
  p.color,
  p.description,
  p.public_description,
  p.available_for_rent,
  p.available_for_sale,
  p.listing_type,
  p.is_published,
  p.published_at,
  p.is_featured,
  p.is_sold_out,
  p.stock_quantity,
  p.display_order,
  p.rent_price,
  p.sale_price,
  p.sale_discount,
  p.default_deposit,
  p.purchase_price,
  p.photo_key,
  p.legacy_photo_url,
  p.condition_notes,
  p.operational_status,
  p.archived_at,
  p.created_at,
  p.updated_at,
  (SELECT COUNT(*)::int FROM booking_items bi WHERE bi.piece_id = p.id AND bi.status = 'picked_up') AS active_rental_count,
  (SELECT COUNT(*)::int FROM booking_items bi WHERE bi.piece_id = p.id AND bi.status = 'reserved') AS reserved_rental_count,
  (SELECT COUNT(*)::int FROM booking_items bi WHERE bi.piece_id = p.id AND bi.status IN ('reserved', 'picked_up')) AS active_booking_count,
  COALESCE((
    SELECT json_agg(b.booking_no ORDER BY bi.created_at ASC)
    FROM booking_items bi
    JOIN bookings b ON b.id = bi.booking_id
    WHERE bi.piece_id = p.id AND bi.status IN ('reserved', 'picked_up')
  ), '[]'::json) AS active_booking_refs,
  (SELECT COUNT(*)::int FROM booking_items bi WHERE bi.piece_id = p.id) AS transaction_count,
  COALESCE((
    SELECT json_agg(
      json_build_object(
        'id', pp.id,
        'photo_key', pp.photo_key,
        'alt_text', pp.alt_text,
        'sort_order', pp.sort_order
      ) ORDER BY pp.sort_order ASC, pp.created_at ASC
    )
    FROM piece_photos pp
    WHERE pp.piece_id = p.id
  ), '[]'::json) AS photos,
  ${DERIVED_STATUS_SQL} AS derived_status
`

const listPiecesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(24),
    search: z.string().trim().max(80).optional().default(''),
    category: z.string().trim().max(80).optional().default('ALL'),
    status: z.enum(['ALL', ...LEGACY_AND_V2_STATUSES]).optional().default('ALL'),
    includeArchived: z.enum(['true', 'false']).optional().default('false'),
    published: z.enum(['ALL', 'true', 'false']).optional().default('ALL'),
    listingType: z.enum(['ALL', ...LISTING_TYPES]).optional().default('ALL'),
    mode: z.enum(['ALL', 'rent', 'sale']).optional().default('ALL'),
    from: z.string().refine(isValidIsoDate, 'Invalid from date').optional(),
    to: z.string().refine(isValidIsoDate, 'Invalid to date').optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.from && !data.to) || (!data.from && data.to)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Both from and to dates must be provided together',
      })
    }
    if (data.from && data.to && data.to < data.from) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'to date cannot be before from date',
      })
    }
  })

const availablePiecesQuerySchema = z
  .object({
    from: z.string().refine(isValidIsoDate, 'Invalid from date').optional(),
    to: z.string().refine(isValidIsoDate, 'Invalid to date').optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.from && !data.to) || (!data.from && data.to)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Both from and to dates must be provided together',
      })
    }
    if (data.from && data.to && data.to < data.from) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'to date cannot be before from date',
      })
    }
  })

const photoUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (val.startsWith('/')) return true
      try {
        const u = new URL(val)
        return u.protocol === 'http:' || u.protocol === 'https:'
      } catch {
        return false
      }
    },
    { message: 'photo_url must be a valid image URL or path' }
  )

const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(90)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase URL-safe ASCII')

const IMAGEKIT_PHOTO_ERROR = 'Each photo must have a valid photo path or URL'

const photoItemSchema = z
  .object({
    photo_key: z.string().trim().min(1).max(500).optional(),
    photo_url: photoUrlSchema.optional(),
    alt_text: z.string().trim().max(300).nullable().optional(),
  })
  .refine((item) => Boolean(item.photo_key || item.photo_url), {
    message: 'Each photo requires photo_key or photo_url',
  })

const createPieceSchema = z
  .object({
    sku: z.string().trim().min(1).max(60).optional(),
    slug: slugSchema.optional(),
    name: z.string().trim().min(1, 'Name is required').max(200),
    category: z.string().trim().min(1).max(120).optional(),
    category_id: z.string().uuid().optional(),
    size: z.string().trim().max(240).optional(),
    available_sizes: z.array(z.string().trim().min(1).max(32)).max(16).optional(),
    sizes: z.array(z.string().trim().min(1).max(32)).max(16).optional(),
    size_availability: z.record(z.string().trim().min(1).max(32), z.boolean()).optional(),
    color: z.string().trim().max(80).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    public_description: z.string().trim().max(2000).nullable().optional(),
    available_for_rent: z.boolean().optional(),
    available_for_sale: z.boolean().optional(),
    listing_type: z.enum(LISTING_TYPES).optional(),
    is_published: z.boolean().optional().default(false),
    is_featured: z.boolean().optional().default(false),
    is_sold_out: z.boolean().optional().default(false),
    stock_quantity: z.coerce.number().int().min(0, 'Stock quantity must be >= 0').max(10000).optional(),
    display_order: z.coerce.number().int().min(0).optional().default(0),
    rent_price: z.coerce.number().finite().min(0, 'Rent price must be >= 0').nullable().optional(),
    sale_price: z.coerce.number().finite().min(0, 'Sale price must be >= 0').nullable().optional(),
    sale_discount: z.coerce.number().finite().min(0, 'Sale discount must be >= 0').optional().default(0),
    default_deposit: z.coerce.number().finite().min(0).optional().default(0),
    purchase_price: z.coerce.number().finite().min(0).nullable().optional(),
    photo_url: photoUrlSchema.nullable().optional(),
    photo_key: z.string().trim().max(500).nullable().optional(),
    photos: z.array(photoItemSchema).max(12).optional(),
    condition_notes: z.string().trim().max(1000).nullable().optional(),
    operational_status: z.enum(OPERATIONAL_STATUSES).optional(),
    status: z.enum(['available', 'rented', 'in_cleaning', 'maintenance', 'active']).optional(),
  })

const updatePieceSchema = z
  .object({
    sku: z.string().trim().min(1).max(60).optional(),
    slug: slugSchema.optional(),
    name: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().min(1).max(120).optional(),
    category_id: z.string().uuid().optional(),
    size: z.string().trim().max(240).optional(),
    available_sizes: z.array(z.string().trim().min(1).max(32)).max(16).optional(),
    sizes: z.array(z.string().trim().min(1).max(32)).max(16).optional(),
    size_availability: z.record(z.string().trim().min(1).max(32), z.boolean()).optional(),
    color: z.string().trim().max(80).nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    public_description: z.string().trim().max(2000).nullable().optional(),
    available_for_rent: z.boolean().optional(),
    available_for_sale: z.boolean().optional(),
    listing_type: z.enum(LISTING_TYPES).optional(),
    is_published: z.boolean().optional(),
    is_featured: z.boolean().optional(),
    is_sold_out: z.boolean().optional(),
    stock_quantity: z.coerce.number().int().min(0, 'Stock quantity must be >= 0').max(10000).optional(),
    display_order: z.coerce.number().int().min(0).optional(),
    rent_price: z.coerce.number().finite().min(0).nullable().optional(),
    sale_price: z.coerce.number().finite().min(0).nullable().optional(),
    sale_discount: z.coerce.number().finite().min(0, 'Sale discount must be >= 0').optional(),
    default_deposit: z.coerce.number().finite().min(0).optional(),
    purchase_price: z.coerce.number().finite().min(0).nullable().optional(),
    photo_url: photoUrlSchema.nullable().optional(),
    photo_key: z.string().trim().max(500).nullable().optional(),
    photos: z.array(photoItemSchema).max(12).optional(),
    condition_notes: z.string().trim().max(1000).nullable().optional(),
    operational_status: z.enum(OPERATIONAL_STATUSES).optional(),
    status: z.enum(['available', 'rented', 'in_cleaning', 'maintenance', 'active']).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

const replacePhotosSchema = z.object({
  photos: z.array(photoItemSchema).max(12),
})

function extractStrictImageKitKey(rawInput) {
  const extracted = extractPhotoKey(rawInput)
  if (!extracted.photo_key) {
    throw new AppError(400, IMAGEKIT_PHOTO_ERROR)
  }
  return extracted.photo_key
}

function normalizePhotosArray(photos, fallbackAltText) {
  return photos.map((item) => ({
    photo_key: extractStrictImageKitKey(item.photo_key ?? item.photo_url),
    alt_text: item.alt_text ?? fallbackAltText,
  }))
}

async function replacePiecePhotoRows(client, pieceId, normalizedPhotos) {
  await client.query(`DELETE FROM piece_photos WHERE piece_id = $1`, [pieceId])
  for (let i = 0; i < normalizedPhotos.length; i += 1) {
    await client.query(
      `INSERT INTO piece_photos (piece_id, photo_key, alt_text, sort_order)
       VALUES ($1, $2, $3, $4)`,
      [pieceId, normalizedPhotos[i].photo_key, normalizedPhotos[i].alt_text, i]
    )
  }
}

const bulkPiecesSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'At least one piece id is required').max(100),
  action: z.enum(['publish', 'unpublish', 'feature', 'unfeature']),
})

async function assertCanPublish(client, pieceId) {
  const check = await client.query(
    `SELECT
       p.category_id,
       p.archived_at,
       p.photo_key,
       p.legacy_photo_url,
       (SELECT COUNT(*)::int FROM piece_photos pp WHERE pp.piece_id = p.id) AS photo_count
     FROM pieces p
     WHERE p.id = $1`,
    [pieceId]
  )
  const row = check.rows[0]
  if (!row) {
    throw new AppError(404, 'Piece not found')
  }
  if (row.archived_at !== null) {
    throw new AppError(422, 'Archived pieces cannot be published')
  }
  if (!row.category_id) {
    throw new AppError(422, 'Category is required before publishing a piece')
  }
  const hasPhoto =
    Number(row.photo_count) > 0 || Boolean(row.photo_key) || Boolean(row.legacy_photo_url)
  return {
    warnings: hasPhoto ? [] : ['no_photo'],
  }
}

async function syncSingleLegacyPhoto(client, pieceId, photoKey, altText) {
  if (photoKey === null) {
    await client.query(`DELETE FROM piece_photos WHERE piece_id = $1`, [pieceId])
    return
  }
  if (!photoKey) return

  const existing = await client.query(
    `SELECT id, sort_order FROM piece_photos WHERE piece_id = $1 AND photo_key = $2 ORDER BY sort_order ASC LIMIT 1`,
    [pieceId, photoKey]
  )
  if (existing.rows.length > 0) {
    if (Number(existing.rows[0].sort_order) !== 0) {
      await client.query(`UPDATE piece_photos SET sort_order = sort_order + 1 WHERE piece_id = $1`, [pieceId])
      await client.query(`UPDATE piece_photos SET sort_order = 0 WHERE id = $1`, [existing.rows[0].id])
    }
    return
  }

  await client.query(`UPDATE piece_photos SET sort_order = sort_order + 1 WHERE piece_id = $1`, [pieceId])
  await client.query(
    `INSERT INTO piece_photos (piece_id, photo_key, alt_text, sort_order)
     VALUES ($1, $2, $3, 0)`,
    [pieceId, photoKey, altText || null]
  )
}

function resolveAvailabilityAndPricing(payload, current = null) {
  const hasExplicitFlags =
    payload.available_for_rent !== undefined || payload.available_for_sale !== undefined

  let availableForRent
  let availableForSale

  if (hasExplicitFlags) {
    availableForRent =
      payload.available_for_rent !== undefined
        ? Boolean(payload.available_for_rent)
        : Boolean(current?.available_for_rent)
    availableForSale =
      payload.available_for_sale !== undefined
        ? Boolean(payload.available_for_sale)
        : Boolean(current?.available_for_sale)
  } else if (payload.listing_type !== undefined) {
    availableForRent = payload.listing_type === 'rent' || payload.listing_type === 'both'
    availableForSale = payload.listing_type === 'sale' || payload.listing_type === 'both'
  } else if (current) {
    availableForRent = Boolean(current.available_for_rent)
    availableForSale = Boolean(current.available_for_sale)
  } else {
    // Legacy minimal API payloads without explicit availability flags
    const hasRentPrice = Number(payload.rent_price) > 0
    const hasSalePrice = Number(payload.sale_price) > 0
    if (hasRentPrice && !hasSalePrice) {
      availableForRent = true
      availableForSale = false
    } else if (hasSalePrice && !hasRentPrice) {
      availableForRent = false
      availableForSale = true
    } else {
      availableForRent = true
      availableForSale = true
    }
  }

  if (!availableForRent && !availableForSale) {
    throw new AppError(
      422,
      'At least one availability option (Available for Rent or Available for Sale) must be enabled.'
    )
  }

  const listingType =
    availableForRent && availableForSale ? 'both' : availableForRent ? 'rent' : 'sale'

  const effectiveRentPrice =
    payload.rent_price !== undefined ? payload.rent_price : current?.rent_price ?? null
  const effectiveSalePrice =
    payload.sale_price !== undefined ? payload.sale_price : current?.sale_price ?? null
  const effectiveSaleDiscount =
    payload.sale_discount !== undefined
      ? Number(payload.sale_discount || 0)
      : Number(current?.sale_discount ?? 0)

  if (
    availableForSale &&
    effectiveSalePrice !== null &&
    effectiveSalePrice !== undefined &&
    effectiveSaleDiscount > Number(effectiveSalePrice)
  ) {
    throw new AppError(422, 'Selling discount cannot exceed the selling price.')
  }

  if (hasExplicitFlags) {
    if (availableForRent && !(Number(effectiveRentPrice) > 0)) {
      throw new AppError(422, 'Rental price must be greater than ₹0 when Available for Rent is enabled.')
    }
    if (availableForSale && !(Number(effectiveSalePrice) > 0)) {
      throw new AppError(422, 'Selling price must be greater than ₹0 when Available for Sale is enabled.')
    }
  }

  return {
    available_for_rent: availableForRent,
    available_for_sale: availableForSale,
    listing_type: listingType,
    sale_discount: availableForSale ? effectiveSaleDiscount : 0,
  }
}

function mapOperationalStatus(operationalStatus, legacyStatus) {
  if (operationalStatus) return operationalStatus
  if (!legacyStatus || legacyStatus === 'available' || legacyStatus === 'active') return 'active'
  if (legacyStatus === 'in_cleaning') return 'in_cleaning'
  if (legacyStatus === 'maintenance') return 'maintenance'
  return undefined
}

async function resolveCategoryId(client, { category_id, category }) {
  if (category_id) {
    const check = await client.query(`SELECT id FROM categories WHERE id = $1`, [category_id])
    if (check.rows.length === 0) {
      throw new AppError(404, 'Category not found')
    }
    return category_id
  }

  const { row } = await upsertCategoryByName(client, category)
  return row.id
}

async function fetchPieceByIdWithJoin(clientOrQuery, id) {
  const runner = typeof clientOrQuery === 'function' ? clientOrQuery : (sql, params) => clientOrQuery.query(sql, params)
  const result = await runner(
    `SELECT ${PIECE_SELECT_SQL}
     FROM pieces p
     JOIN categories c ON c.id = p.category_id
     WHERE p.id = $1`,
    [id]
  )
  return result.rows[0] || null
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      page,
      pageSize,
      search,
      category,
      status,
      includeArchived,
      published,
      listingType,
      mode,
      from,
      to,
    } = listPiecesQuerySchema.parse(req.query)

    const conditions = []
    const params = []

    if (includeArchived !== 'true') {
      conditions.push(`p.archived_at IS NULL`)
    }

    if (published === 'true') {
      conditions.push(`p.is_published = true`)
    } else if (published === 'false') {
      conditions.push(`p.is_published = false`)
    }

    if (mode === 'sale') {
      conditions.push(`p.available_for_sale = true`)
    } else if (mode === 'rent') {
      conditions.push(`p.available_for_rent = true`)
    } else if (listingType === 'both') {
      conditions.push(`p.available_for_rent = true AND p.available_for_sale = true`)
    } else if (listingType === 'rent') {
      conditions.push(`p.available_for_rent = true AND p.available_for_sale = false`)
    } else if (listingType === 'sale') {
      conditions.push(`p.available_for_sale = true AND p.available_for_rent = false`)
    }

    const trimmedSearch = search.trim()
    if (trimmedSearch) {
      params.push(`%${escapeLikePattern(trimmedSearch)}%`)
      const idx = params.length
      conditions.push(`(p.name ILIKE $${idx} ESCAPE '\\' OR p.sku ILIKE $${idx} ESCAPE '\\')`)
    }

    if (category && category !== 'ALL') {
      params.push(category)
      conditions.push(`lower(btrim(c.name)) = lower(btrim($${params.length}))`)
    }

    if (status && status !== 'ALL') {
      const pickedUpSub = `(SELECT COUNT(*)::int FROM booking_items bi WHERE bi.piece_id = p.id AND bi.status = 'picked_up')`
      if (status === 'rented') {
        conditions.push(`${pickedUpSub} >= GREATEST(1, p.stock_quantity)`)
      } else if (status === 'in_cleaning') {
        conditions.push(
          `p.operational_status = 'in_cleaning' AND ${pickedUpSub} < GREATEST(1, p.stock_quantity)`
        )
      } else if (status === 'maintenance') {
        conditions.push(
          `p.operational_status = 'maintenance' AND ${pickedUpSub} < GREATEST(1, p.stock_quantity)`
        )
      } else if (status === 'available' || status === 'active') {
        conditions.push(`(${PIECE_AVAILABLE_SQL})`)
      }
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const offset = (page - 1) * pageSize

    const countResult = await query(
      `SELECT COUNT(*)::int AS count
       FROM pieces p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}`,
      params
    )

    const listParams = [...params]
    let overlapSelectSql = `'[]'::json AS overlapping_bookings`
    if (from && to) {
      listParams.push(from, to)
      const fromIdx = listParams.length - 1
      const toIdx = listParams.length
      overlapSelectSql = `COALESCE((
        SELECT json_agg(
          json_build_object(
            'booking_id', b.id,
            'booking_no', b.booking_no,
            'rent_date', TO_CHAR(bi.rent_date, 'YYYY-MM-DD'),
            'due_date', TO_CHAR(bi.due_date, 'YYYY-MM-DD'),
            'status', bi.status
          )
          ORDER BY bi.rent_date ASC
        )
        FROM booking_items bi
        JOIN bookings b ON b.id = bi.booking_id
        WHERE bi.piece_id = p.id
          AND bi.status IN ('reserved', 'picked_up')
          AND bi.period && daterange($${fromIdx}::date, $${toIdx}::date, '[]')
      ), '[]'::json) AS overlapping_bookings`
    }

    listParams.push(pageSize, offset)
    const dataResult = await query(
      `SELECT ${PIECE_SELECT_SQL}, ${overlapSelectSql}
       FROM pieces p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    )

    return res.status(200).json({
      data: dataResult.rows.map(formatPiece),
      count: countResult.rows[0]?.count ?? 0,
    })
  })
)

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT name
       FROM categories
       ORDER BY sort_order ASC, name ASC`
    )
    return res.status(200).json({
      data: result.rows.map((row) => row.name),
    })
  })
)

router.get(
  '/available',
  asyncHandler(async (req, res) => {
    const { from, to } = availablePiecesQuerySchema.parse(req.query)

    const params = []
    let capacityFilter = `AND (
      SELECT COUNT(*)::int FROM booking_items bi
      WHERE bi.piece_id = p.id AND bi.status = 'picked_up'
    ) < p.stock_quantity`

    if (from && to) {
      params.push(from, to)
      capacityFilter = `AND (
        SELECT COUNT(*)::int FROM booking_items bi
        WHERE bi.piece_id = p.id
          AND bi.status IN ('reserved', 'picked_up')
          AND bi.period && daterange($1::date, $2::date, '[]')
      ) < p.stock_quantity`
    }

    const result = await query(
      `SELECT ${PIECE_SELECT_SQL}
       FROM pieces p
       JOIN categories c ON c.id = p.category_id
       WHERE p.archived_at IS NULL
         AND p.operational_status = 'active'
         AND p.is_sold_out = false
         AND p.stock_quantity > 0
         AND p.available_for_rent = true
         ${capacityFilter}
       ORDER BY p.name ASC`,
      params
    )

    return res.status(200).json({
      data: result.rows.map(formatPiece),
    })
  })
)

router.post(
  '/bulk',
  asyncHandler(async (req, res) => {
    const { ids, action } = bulkPiecesSchema.parse(req.body)

    const summaryResult = await withTransaction(async (client) => {
      const results = []
      const succeededIds = []

      for (const pieceId of ids) {
        await client.query(`SAVEPOINT sp_bulk_piece`)
        try {
          const pieceRes = await client.query(
            `SELECT id, category_id, archived_at, published_at FROM pieces WHERE id = $1 FOR UPDATE`,
            [pieceId]
          )
          if (pieceRes.rows.length === 0) {
            await client.query(`ROLLBACK TO SAVEPOINT sp_bulk_piece`)
            results.push({ id: pieceId, ok: false, status: 404, error: 'Piece not found' })
            continue
          }

          let itemWarnings = []
          if (action === 'publish') {
            const pubCheck = await assertCanPublish(client, pieceId)
            itemWarnings = pubCheck.warnings
            await client.query(
              `UPDATE pieces
               SET is_published = true,
                   published_at = COALESCE(published_at, now())
               WHERE id = $1`,
              [pieceId]
            )
          } else if (action === 'unpublish') {
            await client.query(`UPDATE pieces SET is_published = false WHERE id = $1`, [pieceId])
          } else if (action === 'feature') {
            if (pieceRes.rows[0].archived_at !== null) {
              throw new AppError(422, 'Archived pieces cannot be featured')
            }
            await client.query(`UPDATE pieces SET is_featured = true WHERE id = $1`, [pieceId])
          } else if (action === 'unfeature') {
            await client.query(`UPDATE pieces SET is_featured = false WHERE id = $1`, [pieceId])
          }

          await client.query(`RELEASE SAVEPOINT sp_bulk_piece`)
          succeededIds.push(pieceId)
          results.push({
            id: pieceId,
            ok: true,
            status: 200,
            ...(itemWarnings.length > 0 ? { warnings: itemWarnings } : {}),
          })
        } catch (err) {
          await client.query(`ROLLBACK TO SAVEPOINT sp_bulk_piece`)
          results.push({
            id: pieceId,
            ok: false,
            status: err?.statusCode || 400,
            error: err?.message || 'Bulk action failed',
          })
        }
      }

      if (succeededIds.length > 0) {
        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: `bulk_${action}`,
          entity: 'piece',
          entityId: null,
          details: { ids: succeededIds },
        })
      }

      return {
        results,
        summary: {
          total: results.length,
          succeeded: succeededIds.length,
          failed: results.length - succeededIds.length,
        },
      }
    })

    return res.status(200).json({ data: summaryResult })
  })
)

router.get(
  '/:id/availability',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')
    const piece = await fetchPieceByIdWithJoin(query, id)
    if (!piece) {
      throw new AppError(404, 'Piece not found')
    }

    const blockingRes = await query(
      `SELECT
         b.id AS booking_id,
         b.booking_no,
         b.status AS booking_status,
         bi.status AS item_status,
         TO_CHAR(bi.rent_date, 'YYYY-MM-DD') AS rent_date,
         TO_CHAR(bi.due_date, 'YYYY-MM-DD') AS due_date,
         c.full_name AS customer_name
       FROM booking_items bi
       JOIN bookings b ON b.id = bi.booking_id
       JOIN customers c ON c.id = b.customer_id
       WHERE bi.piece_id = $1
         AND bi.status IN ('reserved', 'picked_up')
       ORDER BY bi.rent_date ASC`,
      [id]
    )

    return res.status(200).json({
      data: {
        piece: formatPiece(piece),
        blockingBookings: blockingRes.rows,
      },
    })
  })
)

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')
    const piece = await fetchPieceByIdWithJoin(query, id)

    if (!piece) {
      throw new AppError(404, 'Piece not found')
    }

    return res.status(200).json({ data: formatPiece(piece) })
  })
)

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createPieceSchema.parse(req.body)
    if (!payload.category_id && !payload.category) {
      throw new AppError(422, 'Category is required before publishing a piece')
    }

    const createdPiece = await withTransaction(async (client) => {
      const normalizedPhotos =
        payload.photos !== undefined ? normalizePhotosArray(payload.photos, payload.name) : null

      let photoKey = null
      if (normalizedPhotos !== null) {
        photoKey = normalizedPhotos[0]?.photo_key ?? null
      } else {
        if (payload.photo_key !== undefined && payload.photo_key !== null && payload.photo_key !== '') {
          photoKey = extractStrictImageKitKey(payload.photo_key)
        }
        if (payload.photo_url !== undefined && payload.photo_url !== null && payload.photo_url !== '') {
          photoKey = extractStrictImageKitKey(payload.photo_url)
        }
      }

      const categoryId = await resolveCategoryId(client, payload)
      const operationalStatus =
        mapOperationalStatus(payload.operational_status, payload.status) || 'active'
      const resolvedSizes = resolvePieceSizeFields(payload) ?? {
        available_sizes: [],
        size: '',
      }
      const rawSizeAvail = payload.size_availability || {}
      const normalizedSizeAvail = {}
      for (const sz of resolvedSizes.available_sizes) {
        normalizedSizeAvail[sz] = rawSizeAvail[sz] !== false
      }
      for (const [sz, flag] of Object.entries(rawSizeAvail)) {
        normalizedSizeAvail[sz] = Boolean(flag)
      }
      const effectiveAvailableSizes = Object.entries(normalizedSizeAvail)
        .filter(([, isAvail]) => isAvail)
        .map(([sz]) => sz)
      const effectiveSizeStr =
        effectiveAvailableSizes.length > 0 ? effectiveAvailableSizes.join(', ') : resolvedSizes.size

      const availability = resolveAvailabilityAndPricing(payload, null)
      const stockQuantity =
        payload.stock_quantity !== undefined
          ? Number(payload.stock_quantity)
          : payload.is_sold_out
            ? 0
            : 1
      const isSoldOut = stockQuantity <= 0 ? true : Boolean(payload.is_sold_out)

      const columns = [
        'name',
        'category_id',
        'size',
        'available_sizes',
        'size_availability',
        'color',
        'description',
        'public_description',
        'available_for_rent',
        'available_for_sale',
        'listing_type',
        'is_published',
        'published_at',
        'is_featured',
        'is_sold_out',
        'stock_quantity',
        'display_order',
        'rent_price',
        'sale_price',
        'sale_discount',
        'default_deposit',
        'purchase_price',
        'photo_key',
        'legacy_photo_url',
        'condition_notes',
        'operational_status',
      ]
      const values = [
        payload.name,
        categoryId,
        effectiveSizeStr,
        effectiveAvailableSizes,
        JSON.stringify(normalizedSizeAvail),
        payload.color ?? null,
        payload.description ?? null,
        payload.public_description ?? null,
        availability.available_for_rent,
        availability.available_for_sale,
        availability.listing_type,
        payload.is_published,
        payload.is_published ? new Date() : null,
        payload.is_featured,
        isSoldOut,
        stockQuantity,
        payload.display_order,
        availability.available_for_rent ? payload.rent_price ?? null : null,
        availability.available_for_sale ? payload.sale_price ?? null : null,
        availability.sale_discount,
        availability.available_for_rent ? payload.default_deposit ?? 0 : 0,
        payload.purchase_price ?? null,
        photoKey,
        null,
        payload.condition_notes ?? null,
        operationalStatus,
      ]

      if (payload.sku) {
        columns.unshift('sku')
        values.unshift(payload.sku)
      }
      if (payload.slug) {
        columns.unshift('slug')
        values.unshift(payload.slug)
      }

      const placeholders = values.map((_, i) => `$${i + 1}`).join(', ')
      const insertRes = await client.query(
        `INSERT INTO pieces (${columns.join(', ')})
         VALUES (${placeholders})
         RETURNING id`,
        values
      )

      const newPieceId = insertRes.rows[0].id
      if (normalizedPhotos !== null) {
        await replacePiecePhotoRows(client, newPieceId, normalizedPhotos)
      } else if (photoKey) {
        await syncSingleLegacyPhoto(client, newPieceId, photoKey, payload.name)
      }
      let publishWarnings = []
      if (payload.is_published) {
        const pubCheck = await assertCanPublish(client, newPieceId)
        publishWarnings = pubCheck.warnings
      }

      const pieceRow = await fetchPieceByIdWithJoin(client, newPieceId)
      const formatted = formatPiece(pieceRow)

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'create',
        entity: 'piece',
        entityId: formatted.id,
        details: { sku: formatted.sku, name: formatted.name, category: formatted.category },
      })

      return { formatted, publishWarnings }
    })

    return res.status(201).json({
      data: createdPiece.formatted,
      ...(createdPiece.publishWarnings.length > 0 ? { warnings: createdPiece.publishWarnings } : {}),
    })
  })
)

router.put(
  '/:id/photos',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')
    const { photos } = replacePhotosSchema.parse(req.body)

    const updatedPiece = await withTransaction(async (client) => {
      const pieceRes = await client.query(
        `SELECT id, name, is_published FROM pieces WHERE id = $1 FOR UPDATE`,
        [id]
      )
      if (pieceRes.rows.length === 0) {
        throw new AppError(404, 'Piece not found')
      }
      const piece = pieceRes.rows[0]

      const normalized = normalizePhotosArray(photos, piece.name)

      await replacePiecePhotoRows(client, id, normalized)

      const pieceRow = await fetchPieceByIdWithJoin(client, id)
      const formatted = formatPiece(pieceRow)

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update_photos',
        entity: 'piece',
        entityId: id,
        details: { count: normalized.length },
      })

      return formatted
    })

    return res.status(200).json({ data: updatedPiece })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')
    const payload = updatePieceSchema.parse(req.body)

    const updatedPiece = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id, name, slug, is_published, published_at,
                available_for_rent, available_for_sale, listing_type,
                rent_price, sale_price, sale_discount, stock_quantity, is_sold_out
         FROM pieces
         WHERE id = $1
         FOR UPDATE`,
        [id]
      )
      if (existing.rows.length === 0) {
        throw new AppError(404, 'Piece not found')
      }
      const current = existing.rows[0]

      if (payload.slug !== undefined && payload.slug !== current.slug && (current.published_at || current.is_published)) {
        throw new AppError(409, 'Slug cannot be changed after a piece has been published')
      }

      const normalizedPhotos =
        payload.photos !== undefined
          ? normalizePhotosArray(payload.photos, payload.name ?? current.name)
          : null

      const updates = {}
      if (payload.sku !== undefined) updates.sku = payload.sku
      if (payload.slug !== undefined) updates.slug = payload.slug
      if (payload.name !== undefined) updates.name = payload.name
      if (payload.category_id !== undefined || payload.category !== undefined) {
        updates.category_id = await resolveCategoryId(client, payload)
      }
      const resolvedSizes = resolvePieceSizeFields(payload)
      if (resolvedSizes !== null || payload.size_availability !== undefined) {
        const baseAvail =
          resolvedSizes !== null
            ? resolvedSizes.available_sizes
            : Array.isArray(current.available_sizes)
              ? current.available_sizes
              : []
        const rawAvailMap =
          payload.size_availability !== undefined
            ? payload.size_availability
            : current.size_availability && typeof current.size_availability === 'object'
              ? current.size_availability
              : {}
        const nextAvailMap = {}
        for (const sz of baseAvail) {
          nextAvailMap[sz] = rawAvailMap[sz] !== false
        }
        if (payload.size_availability !== undefined) {
          for (const [sz, flag] of Object.entries(payload.size_availability)) {
            nextAvailMap[sz] = Boolean(flag)
          }
        }
        const nextAvailableSizes = Object.entries(nextAvailMap)
          .filter(([, ok]) => ok)
          .map(([sz]) => sz)
        updates.size =
          nextAvailableSizes.length > 0
            ? nextAvailableSizes.join(', ')
            : resolvedSizes?.size ?? current.size ?? ''
        updates.available_sizes = nextAvailableSizes
        updates.size_availability = JSON.stringify(nextAvailMap)
      }
      if (payload.color !== undefined) updates.color = payload.color
      if (payload.description !== undefined) updates.description = payload.description
      if (payload.public_description !== undefined) updates.public_description = payload.public_description

      const availabilityChanged =
        payload.available_for_rent !== undefined ||
        payload.available_for_sale !== undefined ||
        payload.listing_type !== undefined ||
        payload.rent_price !== undefined ||
        payload.sale_price !== undefined ||
        payload.sale_discount !== undefined

      if (availabilityChanged) {
        const resolvedAvail = resolveAvailabilityAndPricing(payload, current)
        updates.available_for_rent = resolvedAvail.available_for_rent
        updates.available_for_sale = resolvedAvail.available_for_sale
        updates.listing_type = resolvedAvail.listing_type
        updates.sale_discount = resolvedAvail.sale_discount
        if (!resolvedAvail.available_for_rent) {
          updates.rent_price = null
          updates.default_deposit = 0
        }
        if (!resolvedAvail.available_for_sale) {
          updates.sale_price = null
          updates.sale_discount = 0
        }
      }

      if (payload.is_featured !== undefined) updates.is_featured = payload.is_featured

      if (payload.stock_quantity !== undefined) {
        const openRes = await client.query(
          `SELECT COUNT(*)::int AS open_count
           FROM booking_items
           WHERE piece_id = $1 AND status IN ('reserved', 'picked_up')`,
          [id]
        )
        const openCount = Number(openRes.rows[0]?.open_count ?? 0)
        if (payload.stock_quantity < openCount) {
          throw new AppError(
            409,
            `Cannot reduce stock quantity below ${openCount} active or reserved rental(s).`
          )
        }
        updates.stock_quantity = payload.stock_quantity
        if (payload.stock_quantity <= 0) {
          updates.is_sold_out = true
        } else if (payload.is_sold_out !== true) {
          updates.is_sold_out = false
        }
      } else if (payload.is_sold_out !== undefined) {
        updates.is_sold_out = payload.is_sold_out
        if (payload.is_sold_out === true) {
          updates.stock_quantity = 0
        } else if (Number(current.stock_quantity ?? 0) <= 0) {
          updates.stock_quantity = 1
        }
      }

      if (payload.display_order !== undefined) updates.display_order = payload.display_order
      if (payload.is_published !== undefined) {
        updates.is_published = payload.is_published
        if (payload.is_published === true && !current.published_at) {
          updates.published_at = new Date()
        }
      }
      if (payload.rent_price !== undefined && (updates.available_for_rent ?? current.available_for_rent)) {
        updates.rent_price = payload.rent_price
      }
      if (payload.sale_price !== undefined && (updates.available_for_sale ?? current.available_for_sale)) {
        updates.sale_price = payload.sale_price
      }
      if (payload.default_deposit !== undefined && (updates.available_for_rent ?? current.available_for_rent)) {
        updates.default_deposit = payload.default_deposit
      }
      if (payload.purchase_price !== undefined) updates.purchase_price = payload.purchase_price
      if (payload.condition_notes !== undefined) updates.condition_notes = payload.condition_notes

      const mappedOpStatus = mapOperationalStatus(payload.operational_status, payload.status)
      if (mappedOpStatus !== undefined) {
        updates.operational_status = mappedOpStatus
      }

      let hasPhotoChange = false
      let nextPhotoKey
      if (normalizedPhotos !== null) {
        updates.legacy_photo_url = null
      } else {
        if (payload.photo_key !== undefined) {
          hasPhotoChange = true
          nextPhotoKey =
            payload.photo_key === null || payload.photo_key === ''
              ? null
              : extractStrictImageKitKey(payload.photo_key)
          updates.photo_key = nextPhotoKey
          if (nextPhotoKey === null) updates.legacy_photo_url = null
        }
        if (payload.photo_url !== undefined) {
          hasPhotoChange = true
          nextPhotoKey =
            payload.photo_url === null || payload.photo_url === ''
              ? null
              : extractStrictImageKitKey(payload.photo_url)
          updates.photo_key = nextPhotoKey
          updates.legacy_photo_url = null
        }
      }

      if (Object.keys(updates).length === 0 && normalizedPhotos === null) {
        throw new AppError(400, 'No updatable fields provided')
      }

      if (Object.keys(updates).length > 0) {
        const setClauses = []
        const params = []
        for (const [k, v] of Object.entries(updates)) {
          params.push(v)
          setClauses.push(`${k} = $${params.length}`)
        }
        params.push(id)

        await client.query(
          `UPDATE pieces SET ${setClauses.join(', ')} WHERE id = $${params.length}`,
          params
        )
      }

      if (normalizedPhotos !== null) {
        await replacePiecePhotoRows(client, id, normalizedPhotos)
      } else if (hasPhotoChange && nextPhotoKey !== undefined) {
        await syncSingleLegacyPhoto(client, id, nextPhotoKey, updates.name ?? current.name)
      }

      const resultingPublished =
        updates.is_published !== undefined ? updates.is_published : current.is_published
      let publishWarnings = []
      if (resultingPublished) {
        const pubCheck = await assertCanPublish(client, id)
        publishWarnings = pubCheck.warnings
      }

      const pieceRow = await fetchPieceByIdWithJoin(client, id)
      const formatted = formatPiece(pieceRow)

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'piece',
        entityId: id,
        details: {
          ...updates,
          ...(normalizedPhotos !== null ? { photos_count: normalizedPhotos.length } : {}),
        },
      })

      return { formatted, publishWarnings }
    })

    return res.status(200).json({
      data: updatedPiece.formatted,
      ...(updatedPiece.publishWarnings.length > 0 ? { warnings: updatedPiece.publishWarnings } : {}),
    })
  })
)

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')
    const forceDelete = req.query.force === 'true' || req.body?.force === true

    const result = await withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT id, sku, name, photo_key, archived_at
         FROM pieces
         WHERE id = $1
         FOR UPDATE`,
        [id]
      )
      if (existing.rows.length === 0) {
        throw new AppError(404, 'Piece not found')
      }
      const piece = existing.rows[0]

      const blockingRes = await client.query(
        `SELECT b.booking_no, bi.status AS item_status
         FROM booking_items bi
         JOIN bookings b ON b.id = bi.booking_id
         WHERE bi.piece_id = $1
           AND bi.status IN ('reserved', 'picked_up')
         ORDER BY bi.created_at ASC`,
        [id]
      )

      if (blockingRes.rows.length > 0 && !forceDelete) {
        const refs = blockingRes.rows
          .slice(0, 3)
          .map((r) => `${r.booking_no} (${r.item_status === 'picked_up' ? 'active rental' : 'pending booking'})`)
          .join(', ')
        return {
          status: 409,
          body: {
            error: `Confirmation required: "${piece.name}" is currently on rent or has pending bookings (${refs}).`,
            requiresConfirmation: true,
            activeBookings: blockingRes.rows.map((r) => ({
              booking_no: r.booking_no,
              status: r.item_status === 'picked_up' ? 'active rental' : 'pending booking',
            })),
            requestId: req.requestId,
          },
        }
      }

      const historyRes = await client.query(
        `SELECT COUNT(*)::int AS total_count
         FROM booking_items
         WHERE piece_id = $1`,
        [id]
      )
      const totalTransactions = Number(historyRes.rows[0]?.total_count ?? 0)

      if (totalTransactions > 0 || blockingRes.rows.length > 0) {
        await client.query(
          `UPDATE pieces
           SET archived_at = COALESCE(archived_at, now()),
               is_published = false,
               is_featured = false
           WHERE id = $1`,
          [id]
        )

        const pieceRow = await fetchPieceByIdWithJoin(client, id)
        const formatted = formatPiece(pieceRow)

        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: forceDelete && blockingRes.rows.length > 0 ? 'force_archive' : 'archive',
          entity: 'piece',
          entityId: id,
          details: {
            sku: piece.sku,
            name: piece.name,
            reason: blockingRes.rows.length > 0 ? 'force_delete_while_booked' : 'delete_with_historical_transactions',
            transaction_count: totalTransactions,
            active_booking_refs: blockingRes.rows.map((r) => r.booking_no),
          },
        })

        return {
          status: 200,
          body: {
            action: 'archived',
            message:
              blockingRes.rows.length > 0
                ? `"${piece.name}" was removed from inventory and the website while keeping existing booking records intact.`
                : `"${piece.name}" has historical transactions, so it was archived and hidden from storefront & new orders while preserving all past records.`,
            data: formatted,
          },
        }
      }

      // No associated bookings/sales/invoices/payments: safe for permanent deletion
      const photoKeysRes = await client.query(
        `SELECT photo_key FROM piece_photos WHERE piece_id = $1`,
        [id]
      )
      const candidatePhotoKeys = [
        piece.photo_key,
        ...photoKeysRes.rows.map((r) => r.photo_key),
      ].filter(Boolean)

      await client.query(`UPDATE enquiries SET piece_id = NULL WHERE piece_id = $1`, [id])
      await client.query(
        `UPDATE hero_slides SET link_type = 'none', link_value = NULL WHERE link_type = 'piece' AND link_value = $1`,
        [id]
      )
      await client.query(`DELETE FROM piece_photos WHERE piece_id = $1`, [id])
      await client.query(`DELETE FROM pieces WHERE id = $1`, [id])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'delete',
        entity: 'piece',
        entityId: id,
        details: { sku: piece.sku, name: piece.name },
      })

      return {
        status: 200,
        cleanupKeys: candidatePhotoKeys,
        body: {
          action: 'deleted',
          id,
          message: `"${piece.name}" was permanently deleted from inventory.`,
        },
      }
    })

    if (result.cleanupKeys?.length) {
      deleteUnreferencedImageKitKeys(result.cleanupKeys).catch(() => {})
    }

    return res.status(result.status).json(result.body)
  })
)

router.post(
  '/:id/archive',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')

    const archived = await withTransaction(async (client) => {
      const existing = await client.query(`SELECT id FROM pieces WHERE id = $1 FOR UPDATE`, [id])
      if (existing.rows.length === 0) {
        throw new AppError(404, 'Piece not found')
      }

      const activeUse = await client.query(
        `SELECT id FROM booking_items WHERE piece_id = $1 AND status IN ('reserved', 'picked_up') LIMIT 1`,
        [id]
      )
      if (activeUse.rows.length > 0) {
        throw new AppError(409, 'Cannot archive a piece with reserved or picked-up bookings.')
      }

      await client.query(
        `UPDATE pieces SET archived_at = COALESCE(archived_at, now()), is_published = false WHERE id = $1`,
        [id]
      )

      const pieceRow = await fetchPieceByIdWithJoin(client, id)
      const formatted = formatPiece(pieceRow)

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'archive',
        entity: 'piece',
        entityId: id,
      })

      return formatted
    })

    return res.status(200).json({ data: archived })
  })
)

router.post(
  '/:id/restore',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'piece id')

    const restored = await withTransaction(async (client) => {
      const existing = await client.query(`SELECT id FROM pieces WHERE id = $1 FOR UPDATE`, [id])
      if (existing.rows.length === 0) {
        throw new AppError(404, 'Piece not found')
      }

      await client.query(`UPDATE pieces SET archived_at = NULL WHERE id = $1`, [id])

      const pieceRow = await fetchPieceByIdWithJoin(client, id)
      const formatted = formatPiece(pieceRow)

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'restore',
        entity: 'piece',
        entityId: id,
      })

      return formatted
    })

    return res.status(200).json({ data: restored })
  })
)

export default router
