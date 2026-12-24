import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { assertUuid, escapeLikePattern, formatAdminReview } from '../utils/serializers.js'

const router = Router()

const REVIEW_STATUSES = ['pending', 'approved', 'rejected']

const listReviewsSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['ALL', ...REVIEW_STATUSES]).optional().default('pending'),
  search: z.string().trim().max(80).optional().default(''),
})

const updateReviewSchema = z
  .object({
    status: z.enum(REVIEW_STATUSES).optional(),
    admin_note: z.string().trim().max(500).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

const REVIEW_SELECT_SQL = `
  id, customer_name, rating, review_text, contact_info,
  status, admin_note, moderated_at, created_at, updated_at
`

router.get(
  '/count/pending',
  asyncHandler(async (_req, res) => {
    const result = await query(`SELECT COUNT(*)::int AS count FROM reviews WHERE status = 'pending'`)
    return res.status(200).json({ data: { count: result.rows[0]?.count ?? 0 } })
  })
)

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, status, search } = listReviewsSchema.parse(req.query)

    const conditions = []
    const params = []

    if (status && status !== 'ALL') {
      params.push(status)
      conditions.push(`status = $${params.length}`)
    }

    const trimmedSearch = search.trim()
    if (trimmedSearch) {
      params.push(`%${escapeLikePattern(trimmedSearch)}%`)
      const idx = params.length
      conditions.push(
        `(customer_name ILIKE $${idx} ESCAPE '\\' OR review_text ILIKE $${idx} ESCAPE '\\' OR COALESCE(contact_info, '') ILIKE $${idx} ESCAPE '\\')`
      )
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const offset = (page - 1) * pageSize
    const listParams = [...params, pageSize, offset]

    const [countRes, countsByStatusRes, dataRes] = await Promise.all([
      query(`SELECT COUNT(*)::int AS count FROM reviews ${whereClause}`, params),
      query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
          COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
          COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
          COUNT(*)::int AS all
        FROM reviews
      `),
      query(
        `SELECT ${REVIEW_SELECT_SQL}
         FROM reviews
         ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams
      ),
    ])

    const counts = countsByStatusRes.rows[0] || { pending: 0, approved: 0, rejected: 0, all: 0 }

    return res.status(200).json({
      data: dataRes.rows.map(formatAdminReview),
      count: countRes.rows[0]?.count ?? 0,
      counts,
    })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'review id')
    const payload = updateReviewSchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query(`SELECT id, status FROM reviews WHERE id = $1 FOR UPDATE`, [
        id,
      ])
      if (existingRes.rows.length === 0) {
        throw new AppError(404, 'Review not found')
      }

      const params = []
      const setClauses = []

      if (payload.status !== undefined) {
        params.push(payload.status)
        setClauses.push(`status = $${params.length}`)
        if (payload.status === 'approved' || payload.status === 'rejected') {
          setClauses.push(`moderated_at = now()`)
        } else {
          setClauses.push(`moderated_at = NULL`)
        }
      }

      if (payload.admin_note !== undefined) {
        params.push(payload.admin_note)
        setClauses.push(`admin_note = $${params.length}`)
      }

      params.push(id)
      const updateRes = await client.query(
        `UPDATE reviews
         SET ${setClauses.join(', ')}
         WHERE id = $${params.length}
         RETURNING ${REVIEW_SELECT_SQL}`,
        params
      )

      const review = formatAdminReview(updateRes.rows[0])
      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'review',
        entityId: id,
        details: payload,
      })

      return review
    })

    return res.status(200).json({ data: updated })
  })
)

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'review id')

    await withTransaction(async (client) => {
      const existingRes = await client.query(
        `SELECT id, customer_name, rating, status FROM reviews WHERE id = $1 FOR UPDATE`,
        [id]
      )
      if (existingRes.rows.length === 0) {
        throw new AppError(404, 'Review not found')
      }
      const deletedRow = existingRes.rows[0]

      await client.query(`DELETE FROM reviews WHERE id = $1`, [id])
      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'delete',
        entity: 'review',
        entityId: id,
        details: {
          customer_name: deletedRow.customer_name,
          rating: deletedRow.rating,
          status: deletedRow.status,
        },
      })
    })

    return res.status(200).json({ ok: true })
  })
)

export default router
