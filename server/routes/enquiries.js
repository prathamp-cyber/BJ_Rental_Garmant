import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { assertUuid, escapeLikePattern, formatEnquiry } from '../utils/serializers.js'

const router = Router()

const ENQUIRY_STATUSES = ['new', 'contacted', 'closed']

const listEnquiriesSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  status: z.enum(['ALL', ...ENQUIRY_STATUSES]).optional().default('ALL'),
  intent: z.enum(['ALL', 'buy', 'rent', 'general']).optional().default('ALL'),
  search: z.string().trim().max(80).optional().default(''),
})

const updateEnquirySchema = z
  .object({
    status: z.enum(ENQUIRY_STATUSES).optional(),
    admin_note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

const ENQUIRY_SELECT_SQL = `
  e.id,
  e.name,
  e.phone,
  e.message,
  e.piece_id,
  p.name AS piece_name,
  p.slug AS piece_slug,
  p.photo_key AS piece_photo_key,
  p.listing_type AS piece_listing_type,
  e.source,
  e.intent,
  e.status,
  e.admin_note,
  e.created_at,
  e.updated_at
`

router.get(
  '/count/new',
  asyncHandler(async (_req, res) => {
    const result = await query(`SELECT COUNT(*)::int AS count FROM enquiries WHERE status = 'new'`)
    return res.status(200).json({ data: { count: result.rows[0]?.count ?? 0 } })
  })
)

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, status, intent, search } = listEnquiriesSchema.parse(req.query)

    const conditions = []
    const params = []

    if (status && status !== 'ALL') {
      params.push(status)
      conditions.push(`e.status = $${params.length}`)
    }

    if (intent && intent !== 'ALL') {
      params.push(intent)
      conditions.push(`e.intent = $${params.length}`)
    }

    const trimmedSearch = search.trim()
    if (trimmedSearch) {
      params.push(`%${escapeLikePattern(trimmedSearch)}%`)
      const idx = params.length
      conditions.push(
        `(e.name ILIKE $${idx} ESCAPE '\\' OR e.phone ILIKE $${idx} ESCAPE '\\' OR COALESCE(e.message, '') ILIKE $${idx} ESCAPE '\\' OR COALESCE(p.name, '') ILIKE $${idx} ESCAPE '\\')`
      )
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const offset = (page - 1) * pageSize

    const countResult = await query(
      `SELECT COUNT(*)::int AS count
       FROM enquiries e
       LEFT JOIN pieces p ON p.id = e.piece_id
       ${whereClause}`,
      params
    )

    const listParams = [...params, pageSize, offset]
    const dataResult = await query(
      `SELECT ${ENQUIRY_SELECT_SQL}
       FROM enquiries e
       LEFT JOIN pieces p ON p.id = e.piece_id
       ${whereClause}
       ORDER BY e.created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    )

    return res.status(200).json({
      data: dataResult.rows.map(formatEnquiry),
      count: countResult.rows[0]?.count ?? 0,
    })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'enquiry id')
    const payload = updateEnquirySchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query(`SELECT id FROM enquiries WHERE id = $1 FOR UPDATE`, [id])
      if (existingRes.rows.length === 0) {
        throw new AppError(404, 'Enquiry not found')
      }

      const params = []
      const setClauses = []
      if (payload.status !== undefined) {
        params.push(payload.status)
        setClauses.push(`status = $${params.length}`)
      }
      if (payload.admin_note !== undefined) {
        params.push(payload.admin_note)
        setClauses.push(`admin_note = $${params.length}`)
      }
      params.push(id)

      await client.query(`UPDATE enquiries SET ${setClauses.join(', ')} WHERE id = $${params.length}`, params)

      const fetchRes = await client.query(
        `SELECT ${ENQUIRY_SELECT_SQL}
         FROM enquiries e
         LEFT JOIN pieces p ON p.id = e.piece_id
         WHERE e.id = $1`,
        [id]
      )
      const enquiry = formatEnquiry(fetchRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'enquiry',
        entityId: id,
        details: payload,
      })

      return enquiry
    })

    return res.status(200).json({ data: updated })
  })
)

export default router
