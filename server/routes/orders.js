import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { assertUuid, escapeLikePattern, formatOnlineOrder } from '../utils/serializers.js'

const router = Router()

const listOrdersSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  status: z.enum(['ALL', 'pending_verification', 'verified', 'rejected']).optional().default('ALL'),
  search: z.string().trim().max(80).optional().default(''),
})

const verifyOrderSchema = z.object({
  payment_status: z.enum(['pending_verification', 'verified', 'rejected']),
  verification_note: z.string().trim().max(500).nullable().optional(),
})

router.get(
  '/count/pending',
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT COUNT(*)::int AS count FROM online_orders WHERE payment_status = 'pending_verification'`
    )
    return res.status(200).json({ data: { count: result.rows[0]?.count ?? 0 } })
  })
)

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, status, search } = listOrdersSchema.parse(req.query)

    const conditions = []
    const params = []

    if (status !== 'ALL') {
      params.push(status)
      conditions.push(`payment_status = $${params.length}`)
    }

    const q = search.trim()
    if (q) {
      params.push(`%${escapeLikePattern(q)}%`)
      const idx = params.length
      conditions.push(
        `(order_no ILIKE $${idx} ESCAPE '\\' OR customer_name ILIKE $${idx} ESCAPE '\\' OR customer_phone ILIKE $${idx} ESCAPE '\\' OR upi_reference_id ILIKE $${idx} ESCAPE '\\' OR piece_name ILIKE $${idx} ESCAPE '\\')`
      )
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const offset = (page - 1) * pageSize

    const [countRes, dataRes] = await Promise.all([
      query(`SELECT COUNT(*)::int AS count FROM online_orders ${where}`, params),
      query(
        `SELECT * FROM online_orders ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
    ])

    return res.status(200).json({
      data: dataRes.rows.map(formatOnlineOrder),
      count: countRes.rows[0]?.count ?? 0,
    })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'order id')
    const payload = verifyOrderSchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query(`SELECT * FROM online_orders WHERE id = $1 FOR UPDATE`, [id])
      if (existingRes.rows.length === 0) {
        throw new AppError(404, 'Order not found')
      }
      const existing = existingRes.rows[0]
      const prevStatus = existing.payment_status
      const nextStatus = payload.payment_status

      // Restore reserved stock unit if an unverified/verified order is rejected
      if (prevStatus !== 'rejected' && nextStatus === 'rejected') {
        await client.query(
          `UPDATE pieces
           SET stock_quantity = COALESCE(stock_quantity, 0) + $2,
               is_sold_out = false,
               updated_at = now()
           WHERE id = $1`,
          [existing.piece_id, Number(existing.quantity || 1)]
        )
      } else if (prevStatus === 'rejected' && nextStatus !== 'rejected') {
        // Re-verify stock if moving back out of rejected
        const pieceRes = await client.query(
          `SELECT id, stock_quantity, is_sold_out FROM pieces WHERE id = $1 FOR UPDATE`,
          [existing.piece_id]
        )
        const piece = pieceRes.rows[0]
        const qty = Number(existing.quantity || 1)
        if (!piece || Number(piece.stock_quantity ?? 0) < qty) {
          throw new AppError(409, 'Insufficient stock remaining to reactivate this order')
        }
        await client.query(
          `UPDATE pieces
           SET stock_quantity = stock_quantity - $2,
               is_sold_out = CASE WHEN stock_quantity - $2 <= 0 THEN true ELSE false END,
               updated_at = now()
           WHERE id = $1`,
          [existing.piece_id, qty]
        )
      }

      const verifiedBy = nextStatus === 'pending_verification' ? null : (req.user?.email || 'owner')
      const verifiedAt = nextStatus === 'pending_verification' ? null : new Date().toISOString()

      const updRes = await client.query(
        `UPDATE online_orders
         SET payment_status = $1,
             verification_note = $2,
             verified_by = $3,
             verified_at = $4,
             updated_at = now()
         WHERE id = $5
         RETURNING *`,
        [
          nextStatus,
          payload.verification_note !== undefined ? payload.verification_note : existing.verification_note,
          verifiedBy,
          verifiedAt,
          id,
        ]
      )

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update_order_payment',
        entity: 'online_order',
        entityId: id,
        details: { prevStatus, nextStatus, order_no: existing.order_no },
      })

      return formatOnlineOrder(updRes.rows[0])
    })

    return res.status(200).json({ data: updated })
  })
)

export default router
