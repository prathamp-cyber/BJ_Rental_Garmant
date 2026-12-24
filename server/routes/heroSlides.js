import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { assertUuid, extractPhotoKey, formatHeroSlide } from '../utils/serializers.js'

const router = Router()

const LINK_TYPES = ['none', 'category', 'piece', 'new_arrivals', 'url']
const STATIC_PLACEMENTS = ['homepage', 'collections', 'new_arrivals', 'about', 'reviews', 'contact']
const placementSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .refine(
    (val) => STATIC_PLACEMENTS.includes(val) || /^category:[a-z0-9-]+$/i.test(val),
    'Invalid banner page placement'
  )
const MAX_HERO_BANNERS = 5

const imageInputSchema = z.string().trim().min(1).max(500)

const optionalTimestampSchema = z
  .union([z.string().trim().datetime({ offset: true }), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v))

function normalizeImageKey(input, fieldName) {
  if (input === null || input === undefined) return input
  const extracted = extractPhotoKey(input)
  const key = extracted.photo_key || (input.startsWith('/') ? input : null)
  if (!key) {
    throw new AppError(400, `${fieldName} must be a valid image path or URL`)
  }
  return key
}

function validateLinkAndSchedule({ link_type, link_value, starts_at, ends_at }) {
  if (starts_at && ends_at && new Date(ends_at) < new Date(starts_at)) {
    throw new AppError(400, 'ends_at cannot be earlier than starts_at')
  }
  if ((link_type === 'category' || link_type === 'piece' || link_type === 'url') && !link_value?.trim()) {
    throw new AppError(400, `link_value is required when link_type is '${link_type}'`)
  }
  if (link_type === 'url' && link_value) {
    const v = link_value.trim()
    if (!v.startsWith('/') && !v.startsWith('http://') && !v.startsWith('https://')) {
      throw new AppError(400, 'URL link_value must start with /, http://, or https://')
    }
  }
}

const createSlideSchema = z.object({
  placement: placementSchema.optional().default('homepage'),
  image_key: imageInputSchema.optional(),
  image_url: imageInputSchema.optional(),
  mobile_image_key: imageInputSchema.nullable().optional(),
  mobile_image_url: imageInputSchema.nullable().optional(),
  headline: z.string().trim().min(1, 'Headline is required').max(200),
  subheadline: z.string().trim().max(400).nullable().optional(),
  cta_label: z.string().trim().max(80).nullable().optional(),
  link_type: z.enum(LINK_TYPES).optional().default('none'),
  link_value: z.string().trim().max(500).nullable().optional(),
  sort_order: z.coerce.number().int().min(0).optional(),
  is_active: z.boolean().optional().default(true),
  starts_at: optionalTimestampSchema,
  ends_at: optionalTimestampSchema,
})

const updateSlideSchema = z
  .object({
    placement: placementSchema.optional(),
    image_key: imageInputSchema.optional(),
    image_url: imageInputSchema.optional(),
    mobile_image_key: imageInputSchema.nullable().optional(),
    mobile_image_url: imageInputSchema.nullable().optional(),
    headline: z.string().trim().min(1).max(200).optional(),
    subheadline: z.string().trim().max(400).nullable().optional(),
    cta_label: z.string().trim().max(80).nullable().optional(),
    link_type: z.enum(LINK_TYPES).optional(),
    link_value: z.string().trim().max(500).nullable().optional(),
    sort_order: z.coerce.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    starts_at: optionalTimestampSchema,
    ends_at: optionalTimestampSchema,
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

const reorderSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'ids array cannot be empty').max(200),
})

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
              link_type, link_value, sort_order, is_active, starts_at, ends_at,
              created_at, updated_at
       FROM hero_slides
       ORDER BY placement ASC, sort_order ASC, created_at ASC`
    )
    return res.status(200).json({ data: result.rows.map(formatHeroSlide) })
  })
)

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createSlideSchema.parse(req.body)
    const rawImage = payload.image_key ?? payload.image_url
    if (!rawImage) {
      throw new AppError(400, 'image_key or image_url is required')
    }
    const imageKey = normalizeImageKey(rawImage, 'image_key')
    const rawMobile = payload.mobile_image_key ?? payload.mobile_image_url
    const mobileImageKey =
      rawMobile === undefined || rawMobile === null ? null : normalizeImageKey(rawMobile, 'mobile_image_key')

    validateLinkAndSchedule(payload)

    const created = await withTransaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('hero_slides_sort_order'))`)

      const countRes = await client.query(
        `SELECT COUNT(*)::int AS total FROM hero_slides WHERE placement = $1`,
        [payload.placement]
      )
      if (Number(countRes.rows[0]?.total ?? 0) >= MAX_HERO_BANNERS) {
        throw new AppError(
          409,
          `Maximum ${MAX_HERO_BANNERS} banners reached for ${payload.placement}. Remove an existing banner to add another.`
        )
      }

      let sortOrder = payload.sort_order
      if (sortOrder === undefined) {
        const maxRes = await client.query(
          `SELECT COALESCE(MAX(sort_order) + 1, 0) AS next_order FROM hero_slides WHERE placement = $1`,
          [payload.placement]
        )
        sortOrder = Number(maxRes.rows[0]?.next_order ?? 0)
      }

      const insertRes = await client.query(
        `INSERT INTO hero_slides (
           placement, image_key, mobile_image_key, headline, subheadline, cta_label,
           link_type, link_value, sort_order, is_active, starts_at, ends_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
                   link_type, link_value, sort_order, is_active, starts_at, ends_at,
                   created_at, updated_at`,
        [
          payload.placement,
          imageKey,
          mobileImageKey,
          payload.headline,
          payload.subheadline ?? null,
          payload.cta_label ?? null,
          payload.link_type,
          payload.link_type === 'none' || payload.link_type === 'new_arrivals' ? null : (payload.link_value ?? null),
          sortOrder,
          payload.is_active,
          payload.starts_at ?? null,
          payload.ends_at ?? null,
        ]
      )
      const slide = formatHeroSlide(insertRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'create',
        entity: 'hero_slide',
        entityId: slide.id,
        details: { headline: slide.headline, link_type: slide.link_type, is_active: slide.is_active },
      })

      return slide
    })

    return res.status(201).json({ data: created })
  })
)

router.put(
  '/order',
  asyncHandler(async (req, res) => {
    const { ids } = reorderSchema.parse(req.body)
    const uniqueIds = [...new Set(ids)]
    if (uniqueIds.length !== ids.length) {
      throw new AppError(400, 'Duplicate slide IDs are not allowed')
    }

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query(`SELECT id FROM hero_slides WHERE id = ANY($1::uuid[]) FOR UPDATE`, [
        uniqueIds,
      ])
      if (existingRes.rows.length !== uniqueIds.length) {
        throw new AppError(404, 'One or more hero slides were not found')
      }

      for (let i = 0; i < uniqueIds.length; i += 1) {
        await client.query(`UPDATE hero_slides SET sort_order = $1 WHERE id = $2`, [i, uniqueIds[i]])
      }

      const listRes = await client.query(
        `SELECT id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
                link_type, link_value, sort_order, is_active, starts_at, ends_at,
                created_at, updated_at
         FROM hero_slides
         ORDER BY placement ASC, sort_order ASC, created_at ASC`
      )

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'reorder',
        entity: 'hero_slide',
        entityId: null,
        details: { ids: uniqueIds },
      })

      return listRes.rows.map(formatHeroSlide)
    })

    return res.status(200).json({ data: updated })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'hero slide id')
    const payload = updateSlideSchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query(`SELECT * FROM hero_slides WHERE id = $1 FOR UPDATE`, [id])
      if (existingRes.rows.length === 0) {
        throw new AppError(404, 'Hero slide not found')
      }
      const current = existingRes.rows[0]

      const updates = {}
      const rawImage = payload.image_key ?? payload.image_url
      if (rawImage !== undefined) {
        updates.image_key = normalizeImageKey(rawImage, 'image_key')
      }
      if (payload.mobile_image_key !== undefined || payload.mobile_image_url !== undefined) {
        const rawMobile = payload.mobile_image_key !== undefined ? payload.mobile_image_key : payload.mobile_image_url
        updates.mobile_image_key = rawMobile === null ? null : normalizeImageKey(rawMobile, 'mobile_image_key')
      }
      if (payload.placement !== undefined) updates.placement = payload.placement
      if (payload.headline !== undefined) updates.headline = payload.headline
      if (payload.subheadline !== undefined) updates.subheadline = payload.subheadline
      if (payload.cta_label !== undefined) updates.cta_label = payload.cta_label
      if (payload.link_type !== undefined) updates.link_type = payload.link_type
      if (payload.link_value !== undefined) updates.link_value = payload.link_value
      if (payload.sort_order !== undefined) updates.sort_order = payload.sort_order
      if (payload.is_active !== undefined) updates.is_active = payload.is_active
      if (payload.starts_at !== undefined) updates.starts_at = payload.starts_at
      if (payload.ends_at !== undefined) updates.ends_at = payload.ends_at

      const merged = {
        link_type: updates.link_type ?? current.link_type,
        link_value: updates.link_value !== undefined ? updates.link_value : current.link_value,
        starts_at: updates.starts_at !== undefined ? updates.starts_at : current.starts_at,
        ends_at: updates.ends_at !== undefined ? updates.ends_at : current.ends_at,
      }
      validateLinkAndSchedule(merged)

      if (merged.link_type === 'none' || merged.link_type === 'new_arrivals') {
        updates.link_value = null
      }

      const params = []
      const setClauses = []
      for (const [key, val] of Object.entries(updates)) {
        params.push(val)
        setClauses.push(`${key} = $${params.length}`)
      }
      params.push(id)

      const updateRes = await client.query(
        `UPDATE hero_slides
         SET ${setClauses.join(', ')}
         WHERE id = $${params.length}
         RETURNING id, placement, image_key, mobile_image_key, headline, subheadline, cta_label,
                   link_type, link_value, sort_order, is_active, starts_at, ends_at,
                   created_at, updated_at`,
        params
      )
      const slide = formatHeroSlide(updateRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'hero_slide',
        entityId: id,
        details: updates,
      })

      return slide
    })

    return res.status(200).json({ data: updated })
  })
)

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'hero slide id')

    await withTransaction(async (client) => {
      const delRes = await client.query(`DELETE FROM hero_slides WHERE id = $1 RETURNING id, headline`, [id])
      if (delRes.rows.length === 0) {
        throw new AppError(404, 'Hero slide not found')
      }

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'delete',
        entity: 'hero_slide',
        entityId: id,
        details: { headline: delRes.rows[0].headline },
      })
    })

    return res.status(200).json({ ok: true, id })
  })
)

export default router
