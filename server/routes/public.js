import crypto from 'node:crypto'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { getConfig } from '../config.js'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import {
  getComplementaryCategorySlugs,
  getRelatedCategorySlugs,
} from '../utils/recommendations.js'
import { createSharedRateLimiter, extractClientIp } from '../utils/rateLimit.js'
import {
  assertUuid,
  buildFullPhotoUrl,
  escapeLikePattern,
  extractPhotoKey,
  extractTenDigitPhone,
  formatOnlineOrder,
  formatPublicHeroSlide,
  formatPublicProduct,
  formatPublicReview,
  formatPublicSiteSettings,
} from '../utils/serializers.js'
import {
  ACCESSORY_CATEGORY_SLUGS,
  normalizeSizesList,
  sortSizesForDisplay,
} from '../utils/sizes.js'

const router = Router()

const publicGetLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.status(429).json({
      error: 'Too many requests. Please try again shortly.',
      requestId: req.requestId,
    })
  },
})

const enquiryRateLimiter = createSharedRateLimiter({
  scope: 'enquiry',
  limit: 5,
  windowMs: 60 * 60 * 1000,
  message: 'Too many enquiries submitted from this IP. Please try again in an hour.',
})

const reviewRateLimiter = createSharedRateLimiter({
  scope: 'review_submit',
  limit: 5,
  windowMs: 60 * 60 * 1000,
  message: 'Too many reviews submitted from this IP. Please try again later.',
})

function sendCachedPublicJson(res, body) {
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300')
  return res.status(200).json(body)
}

// Strict column whitelist for public product queries; prices only surfaced inside `prices` when show_prices_publicly is true
const PUBLIC_PRODUCT_SELECT_SQL = `
  p.id,
  p.sku,
  p.slug,
  p.name,
  c.name AS category_name,
  c.slug AS category_slug,
  p.available_for_rent,
  p.available_for_sale,
  p.listing_type,
  p.rent_price,
  p.sale_price,
  p.sale_discount,
  p.stock_quantity,
  p.is_featured,
  p.is_sold_out,
  p.size,
  p.available_sizes,
  p.size_availability,
  p.color,
  p.public_description,
  p.description,
  p.photo_key,
  p.created_at,
  p.published_at,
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
  ), '[]'::json) AS photos
`

const PUBLIC_SETTINGS_SQL = `
  SELECT shop_name, tagline, phone, whatsapp_number, email, address, city,
         opening_hours, maps_url, instagram_url, about_text,
         hero_fallback_headline, hero_fallback_subtext, show_rent_section,
         show_prices_publicly, payment_qr_key, payment_instructions
  FROM site_settings
  WHERE id = 1
`

const ACTIVE_HERO_SLIDES_SQL = `
  SELECT id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
         link_type, link_value, sort_order
  FROM hero_slides
  WHERE placement = 'homepage'
    AND is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  ORDER BY sort_order ASC, created_at ASC
  LIMIT 5
`

const ACTIVE_COLLECTIONS_BANNERS_SQL = `
  SELECT id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
         link_type, link_value, sort_order
  FROM hero_slides
  WHERE placement = 'collections'
    AND is_active = true
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  ORDER BY sort_order ASC, created_at ASC
  LIMIT 5
`

const PUBLIC_CATEGORIES_SQL = `
  SELECT
    c.id,
    c.name,
    c.slug,
    c.image_key,
    c.sort_order,
    COUNT(p.id)::int AS product_count,
    (
      SELECT COALESCE(
        (SELECT pp.photo_key FROM piece_photos pp WHERE pp.piece_id = p2.id ORDER BY pp.sort_order ASC, pp.created_at ASC LIMIT 1),
        p2.photo_key
      )
      FROM pieces p2
      WHERE p2.category_id = c.id
        AND p2.archived_at IS NULL
        AND p2.is_published = true
        AND (
          p2.photo_key IS NOT NULL
          OR EXISTS (SELECT 1 FROM piece_photos pp2 WHERE pp2.piece_id = p2.id)
        )
      ORDER BY p2.is_featured DESC, p2.display_order ASC, p2.published_at DESC NULLS LAST, p2.created_at DESC
      LIMIT 1
    ) AS cover_photo_key
  FROM categories c
  LEFT JOIN pieces p
    ON p.category_id = c.id
   AND p.archived_at IS NULL
   AND p.is_published = true
  WHERE c.is_active = true
  GROUP BY c.id, c.name, c.slug, c.image_key, c.sort_order
  ORDER BY c.sort_order ASC, c.name ASC
`

function formatPublicCategory(row) {
  const effectiveKey = row.image_key || row.cover_photo_key || null
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sort_order: Number(row.sort_order ?? 0),
    product_count: Number(row.product_count ?? 0),
    cover_url: effectiveKey ? buildFullPhotoUrl(effectiveKey) : null,
  }
}

const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(24),
  category: z.string().trim().max(80).optional().default('ALL'),
  listingType: z.enum(['ALL', 'rent', 'sale', 'both']).optional().default('ALL'),
  mode: z.enum(['ALL', 'all', 'buy', 'rent']).optional().default('ALL'),
  featured: z.enum(['ALL', 'true', 'false']).optional().default('ALL'),
  search: z.string().trim().max(80).optional().default(''),
  sizes: z.string().trim().max(240).optional().default(''),
  sort: z.enum(['featured', 'newest', 'name_asc']).optional().default('featured'),
})

function stripHtmlTags(input) {
  return String(input ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function parseIndianMobile(raw) {
  const tenDigit = extractTenDigitPhone(raw)
  return tenDigit && /^[6-9]\d{9}$/.test(tenDigit) ? tenDigit : null
}

router.get(
  '/settings',
  publicGetLimiter,
  asyncHandler(async (_req, res) => {
    const result = await query(PUBLIC_SETTINGS_SQL)
    return sendCachedPublicJson(res, { data: formatPublicSiteSettings(result.rows[0] || null) })
  })
)

router.get(
  '/categories',
  publicGetLimiter,
  asyncHandler(async (_req, res) => {
    const result = await query(PUBLIC_CATEGORIES_SQL)
    return sendCachedPublicJson(res, { data: result.rows.map(formatPublicCategory) })
  })
)

router.get(
  '/collections-banners',
  publicGetLimiter,
  asyncHandler(async (_req, res) => {
    const result = await query(ACTIVE_COLLECTIONS_BANNERS_SQL)
    return sendCachedPublicJson(res, { data: result.rows.map(formatPublicHeroSlide) })
  })
)

router.get(
  '/page-banners',
  publicGetLimiter,
  asyncHandler(async (req, res) => {
    const requestedPlacement = String(req.query.placement || '').trim()
    if (requestedPlacement) {
      const result = await query(
        `SELECT id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
                link_type, link_value, sort_order
         FROM hero_slides
         WHERE placement = $1
           AND is_active = true
           AND (starts_at IS NULL OR starts_at <= now())
           AND (ends_at IS NULL OR ends_at >= now())
         ORDER BY sort_order ASC, created_at ASC
         LIMIT 5`,
        [requestedPlacement]
      )
      return sendCachedPublicJson(res, { data: result.rows.map(formatPublicHeroSlide) })
    }

    const result = await query(
      `SELECT id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
              link_type, link_value, sort_order
       FROM hero_slides
       WHERE placement <> 'homepage'
         AND is_active = true
         AND (starts_at IS NULL OR starts_at <= now())
         AND (ends_at IS NULL OR ends_at >= now())
       ORDER BY placement ASC, sort_order ASC, created_at ASC`
    )
    return sendCachedPublicJson(res, { data: result.rows.map(formatPublicHeroSlide) })
  })
)

router.get(
  '/home',
  publicGetLimiter,
  asyncHandler(async (_req, res) => {
    const [settingsRes, slidesRes, featuredRes, newArrivalsRes, accessoriesRes, categoriesRes, categoryPiecesRes] =
      await Promise.all([
        query(PUBLIC_SETTINGS_SQL),
        query(ACTIVE_HERO_SLIDES_SQL),
        query(
          `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}
           FROM pieces p
           JOIN categories c ON c.id = p.category_id
           WHERE p.archived_at IS NULL
             AND p.is_published = true
             AND c.is_active = true
             AND p.is_featured = true
           ORDER BY p.display_order ASC, p.published_at DESC NULLS LAST, p.created_at DESC
           LIMIT 12`
        ),
        query(
          `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}
           FROM pieces p
           JOIN categories c ON c.id = p.category_id
           WHERE p.archived_at IS NULL
             AND p.is_published = true
             AND c.is_active = true
           ORDER BY p.published_at DESC NULLS LAST, p.created_at DESC
           LIMIT 12`
        ),
        query(
          `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}
           FROM pieces p
           JOIN categories c ON c.id = p.category_id
           WHERE p.archived_at IS NULL
             AND p.is_published = true
             AND c.is_active = true
             AND c.slug = 'accessories'
           ORDER BY p.is_featured DESC, p.display_order ASC, p.published_at DESC NULLS LAST, p.created_at DESC
           LIMIT 12`
        ),
        query(PUBLIC_CATEGORIES_SQL),
        query(
          `SELECT * FROM (
             SELECT
               ${PUBLIC_PRODUCT_SELECT_SQL},
               p.category_id,
               ROW_NUMBER() OVER (
                 PARTITION BY p.category_id
                 ORDER BY p.is_featured DESC, p.display_order ASC, p.published_at DESC NULLS LAST, p.created_at DESC
               ) AS rn
             FROM pieces p
             JOIN categories c ON c.id = p.category_id
             WHERE p.archived_at IS NULL
               AND p.is_published = true
               AND c.is_active = true
           ) ranked
           WHERE ranked.rn <= 6
           ORDER BY ranked.rn ASC`
        ),
      ])

    const showPrices = Boolean(settingsRes.rows[0]?.show_prices_publicly)
    const categories = categoriesRes.rows.map(formatPublicCategory)
    const productsByCategory = new Map()
    for (const row of categoryPiecesRes.rows) {
      if (!productsByCategory.has(row.category_id)) {
        productsByCategory.set(row.category_id, [])
      }
      productsByCategory.get(row.category_id).push(formatPublicProduct(row, { showPrices }))
    }

    const categorySections = categories
      .map((cat) => ({
        category: cat,
        products: productsByCategory.get(cat.id) || [],
      }))
      .filter((sec) => sec.products.length > 0)

    res.setHeader('Cache-Control', 'no-cache')
    return res.status(200).json({
      data: {
        settings: formatPublicSiteSettings(settingsRes.rows[0] || null),
        heroSlides: slidesRes.rows.map(formatPublicHeroSlide),
        featuredProducts: featuredRes.rows.map((r) => formatPublicProduct(r, { showPrices })),
        newArrivals: newArrivalsRes.rows.map((r) => formatPublicProduct(r, { showPrices })),
        groomAccessories: accessoriesRes.rows.map((r) => formatPublicProduct(r, { showPrices })),
        categories,
        categorySections,
      },
    })
  })
)

router.get(
  '/products',
  publicGetLimiter,
  asyncHandler(async (req, res) => {
    const { page, pageSize, category, listingType, mode, featured, search, sizes, sort } =
      listProductsQuerySchema.parse(req.query)

    const isAccessoryCategory = ACCESSORY_CATEGORY_SLUGS.has(String(category || '').trim().toLowerCase())
    const selectedSizes = isAccessoryCategory ? [] : normalizeSizesList(sizes)

    const baseConditions = ['p.archived_at IS NULL', 'p.is_published = true', 'c.is_active = true']
    const baseParams = []

    if (category && category !== 'ALL') {
      baseParams.push(category)
      baseConditions.push(`c.slug = $${baseParams.length}`)
    }

    if (mode === 'buy') {
      baseConditions.push(`p.available_for_sale = true`)
    } else if (mode === 'rent') {
      baseConditions.push(`p.available_for_rent = true AND p.is_sold_out = false AND p.stock_quantity > 0`)
    } else if (listingType === 'sale') {
      baseConditions.push(`p.available_for_sale = true`)
    } else if (listingType === 'rent') {
      baseConditions.push(`p.available_for_rent = true`)
    } else if (listingType === 'both') {
      baseConditions.push(`p.available_for_rent = true AND p.available_for_sale = true`)
    }

    if (featured === 'true') {
      baseConditions.push(`p.is_featured = true`)
    } else if (featured === 'false') {
      baseConditions.push(`p.is_featured = false`)
    }

    const trimmedSearch = search.trim()
    if (trimmedSearch) {
      baseParams.push(`%${escapeLikePattern(trimmedSearch)}%`)
      const idx = baseParams.length
      baseConditions.push(
        `(p.name ILIKE $${idx} ESCAPE '\\' OR COALESCE(p.color, '') ILIKE $${idx} ESCAPE '\\' OR COALESCE(p.public_description, p.description, '') ILIKE $${idx} ESCAPE '\\' OR c.name ILIKE $${idx} ESCAPE '\\')`
      )
    }

    const conditions = [...baseConditions]
    const params = [...baseParams]

    if (selectedSizes.length > 0) {
      params.push(selectedSizes)
      conditions.push(`p.available_sizes && $${params.length}::text[] AND p.is_sold_out = false`)
    }

    const orderBy =
      sort === 'newest'
        ? 'p.created_at DESC, p.published_at DESC NULLS LAST'
        : sort === 'name_asc'
          ? 'p.name ASC'
          : 'p.is_featured DESC, p.display_order ASC, p.published_at DESC NULLS LAST, p.created_at DESC'

    const whereClause = `WHERE ${conditions.join(' AND ')}`
    const offset = (page - 1) * pageSize
    const listParams = [...params, pageSize, offset]

    // Available size facets reflect currently matching non-sold-out apparel items
    const facetWhere = `WHERE ${[
      ...baseConditions,
      'p.is_sold_out = false',
      ...(!category || category === 'ALL' ? [`c.slug <> 'accessories'`] : []),
    ].join(' AND ')}`

    const [countResult, dataResult, settingsFlagRes, facetResult] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS count
         FROM pieces p
         JOIN categories c ON c.id = p.category_id
         ${whereClause}`,
        params
      ),
      query(
        `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}
         FROM pieces p
         JOIN categories c ON c.id = p.category_id
         ${whereClause}
         ORDER BY ${orderBy}
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      ),
      query(`SELECT show_prices_publicly FROM site_settings WHERE id = 1`),
      isAccessoryCategory
        ? Promise.resolve({ rows: [] })
        : query(
            `SELECT s.size_val, COUNT(DISTINCT p.id)::int AS count
             FROM pieces p
             JOIN categories c ON c.id = p.category_id
             CROSS JOIN LATERAL unnest(p.available_sizes) AS s(size_val)
             ${facetWhere}
             GROUP BY s.size_val`,
            baseParams
          ),
    ])

    const showPrices = Boolean(settingsFlagRes.rows[0]?.show_prices_publicly)
    const countMap = new Map(facetResult.rows.map((r) => [r.size_val, Number(r.count ?? 0)]))
    const availableSizes = sortSizesForDisplay(Array.from(countMap.keys())).map((value) => ({
      value,
      count: countMap.get(value) ?? 0,
    }))

    return sendCachedPublicJson(res, {
      data: dataResult.rows.map((r) => formatPublicProduct(r, { showPrices })),
      count: countResult.rows[0]?.count ?? 0,
      availableSizes,
      isAccessoryCategory,
    })
  })
)

router.get(
  '/products/:slug',
  publicGetLimiter,
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim()
    if (!slug) {
      throw new AppError(404, 'Product not found')
    }
    if (slug.length > 120) {
      throw new AppError(400, 'Invalid product slug')
    }

    const [productRes, settingsFlagRes] = await Promise.all([
      query(
        `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}, p.category_id
         FROM pieces p
         JOIN categories c ON c.id = p.category_id
         WHERE p.slug = $1
           AND p.archived_at IS NULL
           AND p.is_published = true
           AND c.is_active = true`,
        [slug]
      ),
      query(`SELECT show_prices_publicly FROM site_settings WHERE id = 1`),
    ])

    if (productRes.rows.length === 0) {
      throw new AppError(404, 'Product not found')
    }

    const row = productRes.rows[0]
    const showPrices = Boolean(settingsFlagRes.rows[0]?.show_prices_publicly)
    const refPrice = Number(row.sale_price ?? row.rent_price ?? 0)
    const relatedCategorySlugs = getRelatedCategorySlugs(row.category_slug)
    const complementarySlugs = getComplementaryCategorySlugs(row.category_slug)

    const [relatedRes, completeRes] = await Promise.all([
      query(
        `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}
         FROM pieces p
         JOIN categories c ON c.id = p.category_id
         WHERE p.archived_at IS NULL
           AND p.is_published = true
           AND c.is_active = true
           AND COALESCE(p.is_sold_out, false) = false
           AND COALESCE(p.stock_quantity, 1) > 0
           AND p.id <> $2
         ORDER BY
           CASE
             WHEN p.category_id = $1 THEN 1
             WHEN LOWER(c.slug) = ANY($5::text[]) THEN 2
             ELSE 3
           END ASC,
           COALESCE(array_position($5::text[], LOWER(c.slug)), 999) ASC,
           (p.listing_type = $3) DESC,
           (CASE WHEN $4 > 0 THEN ABS(COALESCE(p.sale_price, p.rent_price, $4) - $4) ELSE 0 END) ASC,
           p.is_featured DESC,
           p.display_order ASC,
           p.published_at DESC NULLS LAST,
           p.created_at DESC
         LIMIT 6`,
        [row.category_id, row.id, row.listing_type || 'both', refPrice, relatedCategorySlugs]
      ),
      complementarySlugs.length > 0
        ? query(
            `SELECT ${PUBLIC_PRODUCT_SELECT_SQL}
             FROM pieces p
             JOIN categories c ON c.id = p.category_id
             WHERE p.archived_at IS NULL
               AND p.is_published = true
               AND c.is_active = true
               AND COALESCE(p.is_sold_out, false) = false
               AND COALESCE(p.stock_quantity, 1) > 0
               AND p.id <> $1
               AND p.category_id <> $2
               AND LOWER(c.slug) = ANY($3::text[])
             ORDER BY
               array_position($3::text[], LOWER(c.slug)) ASC,
               p.is_featured DESC,
               p.display_order ASC,
               p.published_at DESC NULLS LAST
             LIMIT 8`,
            [row.id, row.category_id, complementarySlugs]
          )
        : Promise.resolve({ rows: [] }),
    ])

    const completeIds = new Set(completeRes.rows.map((r) => r.id))
    const relatedRows = relatedRes.rows.filter(
      (r) => r.category_id === row.category_id || !completeIds.has(r.id)
    )
    const relatedIds = new Set(relatedRows.map((r) => r.id))
    const completeRows = completeRes.rows.filter((r) => !relatedIds.has(r.id))

    return sendCachedPublicJson(res, {
      data: formatPublicProduct(row, { showPrices }),
      relatedProducts: relatedRows.map((r) => formatPublicProduct(r, { showPrices })),
      completeTheLook: completeRows.map((r) => formatPublicProduct(r, { showPrices })),
    })
  })
)

const createEnquirySchema = z.object({
  name: z.string().max(120, 'Name cannot exceed 120 characters'),
  phone: z.string().max(30, 'Phone number is too long'),
  message: z.string().max(1000, 'Message cannot exceed 1000 characters').nullable().optional(),
  piece_id: z.string().uuid().nullable().optional(),
  piece_slug: z.string().trim().max(120).nullable().optional(),
  source: z.enum(['website', 'callback_request']).optional().default('website'),
  intent: z.enum(['buy', 'rent', 'general']).nullable().optional(),
  website: z.string().max(200).optional(),
  honeypot: z.string().max(200).optional(),
  company: z.string().max(200).optional(),
})

router.post(
  '/enquiries',
  enquiryRateLimiter,
  asyncHandler(async (req, res) => {
    const raw = createEnquirySchema.parse(req.body ?? {})

    // Silent bot trap: if any honeypot field is filled, pretend it succeeded without writing
    if (
      (raw.website && raw.website.trim() !== '') ||
      (raw.honeypot && raw.honeypot.trim() !== '') ||
      (raw.company && raw.company.trim() !== '')
    ) {
      return res.status(200).json({ ok: true })
    }

    const cleanName = stripHtmlTags(raw.name)
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new AppError(400, 'Name must be between 2 and 80 characters')
    }

    const phone = parseIndianMobile(raw.phone)
    if (!phone) {
      throw new AppError(400, 'Please enter a valid 10-digit Indian mobile number')
    }

    const cleanMessage = raw.message ? stripHtmlTags(raw.message) : null
    if (cleanMessage && cleanMessage.length > 500) {
      throw new AppError(400, 'Message cannot exceed 500 characters')
    }

    let resolvedPieceId = raw.piece_id ?? null
    if (resolvedPieceId) {
      const pieceCheck = await query(
        `SELECT id FROM pieces WHERE id = $1 AND archived_at IS NULL AND is_published = true`,
        [resolvedPieceId]
      )
      if (pieceCheck.rows.length === 0) {
        throw new AppError(400, 'Referenced product is not available')
      }
    } else if (raw.piece_slug) {
      const pieceCheck = await query(
        `SELECT id FROM pieces WHERE slug = $1 AND archived_at IS NULL AND is_published = true`,
        [raw.piece_slug]
      )
      if (pieceCheck.rows.length === 0) {
        throw new AppError(400, 'Referenced product is not available')
      }
      resolvedPieceId = pieceCheck.rows[0].id
    }

    await query(
      `INSERT INTO enquiries (name, phone, message, piece_id, source, intent, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'new')`,
      [cleanName, phone, cleanMessage || null, resolvedPieceId, raw.source, raw.intent ?? null]
    )

    return res.status(201).json({ ok: true })
  })
)

const listPublicReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(12),
})

const createReviewSchema = z.object({
  customer_name: z.string().max(120, 'Name cannot exceed 120 characters'),
  rating: z.coerce.number().int().min(1, 'Rating must be between 1 and 5').max(5, 'Rating must be between 1 and 5'),
  review_text: z.string().max(1500, 'Review cannot exceed 1500 characters'),
  contact_info: z.string().max(120, 'Contact cannot exceed 120 characters').nullable().optional(),
  website: z.string().max(200).optional(),
  honeypot: z.string().max(200).optional(),
  company: z.string().max(200).optional(),
})

router.get(
  '/reviews',
  publicGetLimiter,
  asyncHandler(async (req, res) => {
    const { page, pageSize } = listPublicReviewsQuerySchema.parse(req.query)
    const offset = (page - 1) * pageSize

    const [summaryRes, dataRes] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS total_approved,
           ROUND(AVG(rating)::numeric, 1) AS average_rating
         FROM reviews
         WHERE status = 'approved'`
      ),
      query(
        `SELECT id, customer_name, rating, review_text, created_at
         FROM reviews
         WHERE status = 'approved'
         ORDER BY created_at DESC
         LIMIT $1 OFFSET $2`,
        [pageSize, offset]
      ),
    ])

    const totalApproved = summaryRes.rows[0]?.total_approved ?? 0
    const avgRaw = summaryRes.rows[0]?.average_rating
    const averageRating = totalApproved > 0 && avgRaw !== null ? Number(avgRaw) : null

    res.setHeader('Cache-Control', 'no-cache')
    return res.status(200).json({
      data: dataRes.rows.map(formatPublicReview),
      count: totalApproved,
      summary: {
        total_approved: totalApproved,
        average_rating: averageRating,
      },
    })
  })
)

router.post(
  '/reviews',
  reviewRateLimiter,
  asyncHandler(async (req, res) => {
    const raw = createReviewSchema.parse(req.body ?? {})

    // Silent bot trap
    if (
      (raw.website && raw.website.trim() !== '') ||
      (raw.honeypot && raw.honeypot.trim() !== '') ||
      (raw.company && raw.company.trim() !== '')
    ) {
      return res.status(200).json({
        ok: true,
        message: 'Thank you for your review. It has been submitted for approval.',
      })
    }

    const cleanName = stripHtmlTags(raw.customer_name)
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new AppError(400, 'Please enter your name (2 to 80 characters)')
    }

    const cleanReview = stripHtmlTags(raw.review_text)
    if (cleanReview.length < 10 || cleanReview.length > 1000) {
      throw new AppError(400, 'Please write a review between 10 and 1000 characters')
    }

    const cleanContact = raw.contact_info ? stripHtmlTags(raw.contact_info) : null
    if (cleanContact && cleanContact.length > 120) {
      throw new AppError(400, 'Contact information cannot exceed 120 characters')
    }

    await query(
      `INSERT INTO reviews (customer_name, rating, review_text, contact_info, status)
       VALUES ($1, $2, $3, $4, 'pending')`,
      [cleanName, raw.rating, cleanReview, cleanContact || null]
    )

    return res.status(201).json({
      ok: true,
      message: 'Thank you for sharing your experience. Your review has been submitted and will appear once approved.',
    })
  })
)

const proofSignLimiter = createSharedRateLimiter({
  scope: 'public_proof_sign',
  limit: 8,
  windowMs: 15 * 60 * 1000,
  message: 'Too many screenshot upload attempts. Please wait a few minutes and try again.',
})

const orderRateLimiter = createSharedRateLimiter({
  scope: 'public_order',
  limit: 10,
  windowMs: 15 * 60 * 1000,
  message: 'Too many order submissions. Please wait a few minutes or call our showroom.',
})

const signProofSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp'], {
    errorMap: () => ({ message: 'Only JPEG, PNG, or WebP screenshots are supported.' }),
  }),
  size: z
    .number()
    .finite()
    .int()
    .positive('Screenshot file appears empty.')
    .max(10 * 1024 * 1024, 'Screenshot size must be 10MB or less.'),
})

const createPublicOrderSchema = z.object({
  piece_id: z.string().uuid('Invalid product selection'),
  selected_size: z.string().trim().min(1, 'Please select a size').max(32),
  customer_name: z.string().trim().min(2, 'Please enter your full name').max(120),
  customer_phone: z.string().trim().min(10, 'Please enter a valid 10-digit mobile number').max(30),
  customer_address: z.string().trim().max(500).nullable().optional(),
  customer_notes: z.string().trim().max(500).nullable().optional(),
  upi_reference_id: z
    .string()
    .trim()
    .min(6, 'Please enter a valid UPI Transaction / Reference ID (at least 6 characters)')
    .max(80),
  payment_screenshot_url: z.string().trim().max(500).nullable().optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
})

router.post(
  '/upload-proof/sign',
  proofSignLimiter,
  asyncHandler(async (req, res) => {
    signProofSchema.parse(req.body ?? {})
    const {
      imagekitConfigured,
      imagekitPublicKey: publicKey,
      imagekitPrivateKey: privateKey,
      imagekitUrlEndpoint: urlEndpoint,
    } = getConfig()

    if (!imagekitConfigured || !publicKey || !privateKey || !urlEndpoint) {
      throw new AppError(503, 'Screenshot upload is temporarily unavailable.')
    }

    const token = crypto.randomUUID()
    const expire = Math.floor(Date.now() / 1000) + 300
    const signature = crypto
      .createHmac('sha1', privateKey)
      .update(`${token}${expire}`)
      .digest('hex')

    return res.status(200).json({
      data: {
        token,
        expire,
        signature,
        publicKey,
        urlEndpoint,
        uploadUrl: 'https://upload.imagekit.io/api/v1/files/upload',
        folder: '/payment-proofs',
        maxBytes: 10 * 1024 * 1024,
      },
    })
  })
)

router.post(
  '/orders',
  orderRateLimiter,
  asyncHandler(async (req, res) => {
    const raw = createPublicOrderSchema.parse(req.body ?? {})
    const pieceId = assertUuid(raw.piece_id, 'piece_id')

    const cleanName = raw.customer_name.replace(/<[^>]*>/g, '').trim()
    if (cleanName.length < 2) {
      throw new AppError(400, 'Please enter your full name (at least 2 characters)')
    }

    const phoneDigits = extractTenDigitPhone(raw.customer_phone)
    if (!phoneDigits || phoneDigits.length !== 10) {
      throw new AppError(400, 'Please enter a valid 10-digit Indian mobile number')
    }

    const upiRef = raw.upi_reference_id.replace(/\s+/g, '').toUpperCase()
    if (upiRef.length < 6) {
      throw new AppError(400, 'Please enter a valid UPI Transaction / Reference ID')
    }

    let screenshotKey = null
    if (raw.payment_screenshot_url) {
      const extracted = extractPhotoKey(raw.payment_screenshot_url)
      screenshotKey = extracted.photo_key || null
    }

    const created = await withTransaction(async (client) => {
      if (raw.idempotency_key) {
        const idemRes = await client.query(
          `SELECT * FROM online_orders WHERE idempotency_key = $1`,
          [raw.idempotency_key]
        )
        if (idemRes.rows.length > 0) {
          return formatOnlineOrder(idemRes.rows[0])
        }
      }

      const settingsRes = await client.query(
        `SELECT payment_qr_key FROM site_settings WHERE id = 1`
      )
      if (!settingsRes.rows[0]?.payment_qr_key) {
        throw new AppError(
          400,
          'Online QR payment is currently unavailable. Please call our showroom to complete this purchase.'
        )
      }

      const pieceRes = await client.query(
        `SELECT p.*, (
           SELECT pp.photo_key FROM piece_photos pp
           WHERE pp.piece_id = p.id
           ORDER BY pp.sort_order ASC, pp.created_at ASC
           LIMIT 1
         ) AS cover_photo_key
         FROM pieces p
         WHERE p.id = $1 AND p.archived_at IS NULL
         FOR UPDATE`,
        [pieceId]
      )
      if (pieceRes.rows.length === 0) {
        throw new AppError(404, 'This garment is no longer available.')
      }

      const piece = pieceRes.rows[0]
      if (!piece.is_published || !piece.available_for_sale) {
        throw new AppError(409, 'This garment is not currently available for online purchase.')
      }

      const currentStock = Number(piece.stock_quantity ?? (piece.is_sold_out ? 0 : 1))
      if (piece.is_sold_out || currentStock <= 0) {
        throw new AppError(409, 'This garment just went out of stock. Please call our showroom.')
      }

      const sizeAvail =
        piece.size_availability && typeof piece.size_availability === 'object'
          ? piece.size_availability
          : {}
      const normalizedAvailSizes = normalizeSizesList(
        Array.isArray(piece.available_sizes) && piece.available_sizes.length > 0
          ? piece.available_sizes
          : piece.size || ''
      )
      const selectedSize = raw.selected_size.trim()
      const sizeExplicitlyDisabled = sizeAvail[selectedSize] === false
      const sizeIsKnown =
        normalizedAvailSizes.includes(selectedSize) || sizeAvail[selectedSize] === true
      if (sizeExplicitlyDisabled || !sizeIsKnown) {
        throw new AppError(
          409,
          `Size ${selectedSize} is currently unavailable. Please choose another available size.`
        )
      }

      const dupRes = await client.query(
        `SELECT id FROM online_orders
         WHERE piece_id = $1
           AND selected_size = $2
           AND customer_phone = $3
           AND upi_reference_id = $4
           AND created_at >= now() - interval '15 minutes'
         LIMIT 1`,
        [pieceId, selectedSize, phoneDigits, upiRef]
      )
      if (dupRes.rows.length > 0) {
        throw new AppError(409, 'This order and UPI reference have already been submitted.')
      }

      const basePrice = Number(piece.sale_price ?? 0)
      const discountAmt = Math.max(0, Number(piece.sale_discount ?? 0))
      const unitPrice = Number(Math.max(0, basePrice - discountAmt).toFixed(2))
      if (unitPrice <= 0) {
        throw new AppError(400, 'Online price is not configured for this item. Please call our showroom.')
      }

      await client.query(
        `UPDATE pieces
         SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 1) - 1),
             is_sold_out = CASE WHEN COALESCE(stock_quantity, 1) - 1 <= 0 THEN true ELSE false END,
             updated_at = now()
         WHERE id = $1`,
        [pieceId]
      )

      const seqRes = await client.query(`SELECT nextval('online_order_no_seq')::bigint AS seq`)
      const seqNum = String(seqRes.rows[0]?.seq || 1).padStart(4, '0')
      const year = new Date().getFullYear()
      const orderNo = `ORD-${year}-${seqNum}`

      const insertRes = await client.query(
        `INSERT INTO online_orders (
           order_no, piece_id, piece_name, piece_sku, piece_photo_key,
           selected_size, quantity, unit_price, total_amount,
           customer_name, customer_phone, customer_address, customer_notes,
           upi_reference_id, payment_screenshot_key, payment_status, idempotency_key
         )
         VALUES ($1, $2, $3, $4, $5, $6, 1, $7, $7, $8, $9, $10, $11, $12, $13, 'pending_verification', $14)
         RETURNING *`,
        [
          orderNo,
          pieceId,
          piece.name,
          piece.sku || null,
          piece.cover_photo_key || piece.photo_key || null,
          selectedSize,
          unitPrice,
          cleanName,
          phoneDigits,
          raw.customer_address ? raw.customer_address.replace(/<[^>]*>/g, '').trim() : null,
          raw.customer_notes ? raw.customer_notes.replace(/<[^>]*>/g, '').trim() : null,
          upiRef,
          screenshotKey,
          raw.idempotency_key || null,
        ]
      )

      await writeAuditLog(client, {
        actor: `customer:${phoneDigits}`,
        action: 'create_online_order',
        entity: 'online_order',
        entityId: insertRes.rows[0].id,
        details: {
          order_no: orderNo,
          piece_id: pieceId,
          selected_size: selectedSize,
          total_amount: unitPrice,
          ip: extractClientIp(req),
        },
      })

      return formatOnlineOrder(insertRes.rows[0])
    })

    return res.status(201).json({ data: created })
  })
)

export default router
