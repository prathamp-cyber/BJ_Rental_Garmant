import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import {
  assertUuid,
  escapeLikePattern,
  formatCustomer,
  normalizePhone,
} from '../utils/serializers.js'
import { upsertActiveCustomerByPhone } from '../utils/upserts.js'

const router = Router()

const ID_PROOF_TYPES = ['aadhaar', 'pan', 'driving_license', 'voter_id', 'passport', 'other']

const listCustomersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  search: z.string().trim().max(80).optional().default(''),
  includeArchived: z.enum(['true', 'false']).optional().default('false'),
})

const createCustomerSchema = z.object({
  full_name: z.string().trim().min(1, 'Customer name is required').max(200),
  phone: z.string().trim().min(10, 'Phone number is required').max(30),
  alt_phone: z.string().trim().max(30).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  city: z.string().trim().max(120).nullable().optional(),
  id_proof_type: z.enum(ID_PROOF_TYPES).nullable().optional(),
  id_proof_last4: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{4}$/, 'id_proof_last4 must be exactly 4 alphanumeric characters')
    .nullable()
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
})

const updateCustomerSchema = createCustomerSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, search, includeArchived } = listCustomersQuerySchema.parse(req.query)

    const conditions = []
    const params = []

    if (includeArchived !== 'true') {
      conditions.push(`c.archived_at IS NULL`)
    }

    const trimmedSearch = search.trim()
    if (trimmedSearch) {
      params.push(`%${escapeLikePattern(trimmedSearch)}%`)
      const idx = params.length
      conditions.push(`(c.full_name ILIKE $${idx} ESCAPE '\\' OR c.phone ILIKE $${idx} ESCAPE '\\')`)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const offset = (page - 1) * pageSize

    const countResult = await query(
      `SELECT COUNT(*)::int AS count FROM customers c ${whereClause}`,
      params
    )

    const listParams = [...params, pageSize, offset]
    const dataResult = await query(
      `SELECT c.*
       FROM customers c
       ${whereClause}
       ORDER BY c.created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    )

    return res.status(200).json({
      data: dataResult.rows.map(formatCustomer),
      count: countResult.rows[0]?.count ?? 0,
    })
  })
)

router.get(
  '/lookup',
  asyncHandler(async (req, res) => {
    const rawPhone = String(req.query.phone || '').trim()
    if (!rawPhone || rawPhone.length > 30) {
      throw new AppError(400, !rawPhone ? 'phone query parameter is required' : 'Invalid phone parameter')
    }
    const phone = normalizePhone(rawPhone)

    const result = await query(
      `SELECT *
       FROM customers
       WHERE phone = $1 AND archived_at IS NULL
       LIMIT 1`,
      [phone]
    )

    if (result.rows.length === 0) {
      throw new AppError(404, 'Customer not found')
    }

    return res.status(200).json({ data: formatCustomer(result.rows[0]) })
  })
)

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'customer id')

    const customerRes = await query(`SELECT * FROM customers WHERE id = $1`, [id])
    if (customerRes.rows.length === 0) {
      throw new AppError(404, 'Customer not found')
    }

    const historyRes = await query(
      `SELECT
         b.id,
         b.booking_no,
         b.status,
         TO_CHAR(b.rent_date, 'YYYY-MM-DD') AS rent_date,
         TO_CHAR(b.due_date, 'YYYY-MM-DD') AS due_date,
         TO_CHAR(b.event_date, 'YYYY-MM-DD') AS event_date,
         b.returned_at,
         b.created_at,
         bf.charges_total,
         bf.paid_in_charges,
         bf.balance_due,
         bf.deposit_held,
         bf.payment_status,
         bf.overdue_days
       FROM bookings b
       JOIN booking_financials bf ON bf.booking_id = b.id
       WHERE b.customer_id = $1
       ORDER BY b.created_at DESC`,
      [id]
    )

    const totalsRes = await query(
      `SELECT
         COUNT(*)::int AS total_bookings,
         COUNT(*) FILTER (WHERE b.status IN ('reserved', 'active'))::int AS open_bookings,
         COALESCE(SUM(bf.charges_total) FILTER (WHERE b.status <> 'cancelled'), 0)::numeric(10, 2) AS total_charges,
         COALESCE(SUM(bf.paid_in_charges), 0)::numeric(10, 2) AS total_paid,
         COALESCE(SUM(bf.balance_due) FILTER (WHERE b.status <> 'cancelled'), 0)::numeric(10, 2) AS total_balance_due,
         COALESCE(SUM(bf.deposit_held), 0)::numeric(10, 2) AS total_deposit_held
       FROM bookings b
       JOIN booking_financials bf ON bf.booking_id = b.id
       WHERE b.customer_id = $1`,
      [id]
    )

    const t = totalsRes.rows[0]
    return res.status(200).json({
      data: {
        ...formatCustomer(customerRes.rows[0]),
        bookings: historyRes.rows.map((r) => ({
          ...r,
          charges_total: Number(r.charges_total),
          paid_in_charges: Number(r.paid_in_charges),
          balance_due: Number(r.balance_due),
          deposit_held: Number(r.deposit_held),
          overdue_days: Number(r.overdue_days),
        })),
        totals: {
          totalBookings: t.total_bookings,
          openBookings: t.open_bookings,
          totalCharges: Number(t.total_charges),
          totalPaid: Number(t.total_paid),
          totalBalanceDue: Number(t.total_balance_due),
          totalDepositHeld: Number(t.total_deposit_held),
        },
      },
    })
  })
)

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createCustomerSchema.parse(req.body)
    const normalizedPhone = normalizePhone(payload.phone)
    const normalizedPayload = {
      ...payload,
      alt_phone: payload.alt_phone?.trim() ? normalizePhone(payload.alt_phone) : null,
    }

    const { customer, created } = await withTransaction(async (client) => {
      const { row, created: wasInserted } = await upsertActiveCustomerByPhone(
        client,
        normalizedPayload,
        normalizedPhone
      )
      const formatted = formatCustomer(row)

      if (wasInserted) {
        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: 'create',
          entity: 'customer',
          entityId: formatted.id,
          details: { full_name: formatted.full_name, phone: formatted.phone },
        })
      }

      return { customer: formatted, created: wasInserted }
    })

    return res.status(created ? 201 : 200).json({ data: customer })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'customer id')
    const payload = updateCustomerSchema.parse(req.body)

    const updated = await withTransaction(async (client) => {
      const currentRes = await client.query(`SELECT * FROM customers WHERE id = $1 FOR UPDATE`, [id])
      if (currentRes.rows.length === 0) {
        throw new AppError(404, 'Customer not found')
      }

      const updates = { ...payload }
      if (updates.alt_phone !== undefined) {
        updates.alt_phone = updates.alt_phone?.trim() ? normalizePhone(updates.alt_phone) : null
      }
      if (updates.phone !== undefined) {
        updates.phone = normalizePhone(updates.phone)
        const dup = await client.query(
          `SELECT id FROM customers WHERE phone = $1 AND archived_at IS NULL AND id <> $2`,
          [updates.phone, id]
        )
        if (dup.rows.length > 0) {
          throw new AppError(409, 'Another active customer already uses this phone number.')
        }
      }

      const setClauses = []
      const params = []
      for (const [k, v] of Object.entries(updates)) {
        if (v !== undefined) {
          params.push(v)
          setClauses.push(`${k} = $${params.length}`)
        }
      }

      params.push(id)
      const updateRes = await client.query(
        `UPDATE customers
         SET ${setClauses.join(', ')}
         WHERE id = $${params.length}
         RETURNING *`,
        params
      )

      const customer = formatCustomer(updateRes.rows[0])
      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'update',
        entity: 'customer',
        entityId: customer.id,
        details: updates,
      })

      return customer
    })

    return res.status(200).json({ data: updated })
  })
)

router.post(
  '/:id/archive',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'customer id')

    const archived = await withTransaction(async (client) => {
      const currentRes = await client.query(`SELECT * FROM customers WHERE id = $1 FOR UPDATE`, [id])
      if (currentRes.rows.length === 0) {
        throw new AppError(404, 'Customer not found')
      }

      const openBookings = await client.query(
        `SELECT id FROM bookings WHERE customer_id = $1 AND status IN ('reserved', 'active') LIMIT 1`,
        [id]
      )
      if (openBookings.rows.length > 0) {
        throw new AppError(409, 'Cannot archive customer with reserved or active bookings.')
      }

      const updateRes = await client.query(
        `UPDATE customers SET archived_at = COALESCE(archived_at, now()) WHERE id = $1 RETURNING *`,
        [id]
      )
      const customer = formatCustomer(updateRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'archive',
        entity: 'customer',
        entityId: customer.id,
      })

      return customer
    })

    return res.status(200).json({ data: archived })
  })
)

export default router
