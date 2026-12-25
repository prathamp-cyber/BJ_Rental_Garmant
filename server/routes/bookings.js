import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
import { syncOrCreateInvoice } from '../utils/invoiceSync.js'
import {
  assertRentalCapacity,
  throwConflictFromExclusionError,
} from '../utils/bookingConflicts.js'
import {
  assertUuid,
  escapeLikePattern,
  formatBooking,
  formatPayment,
  isValidIsoDate,
  normalizePhone,
} from '../utils/serializers.js'
import { upsertActiveCustomerByPhone } from '../utils/upserts.js'
import {
  BOOKING_DEPOSIT_HELD_SQL,
  BOOKING_OVERDUE_RENTAL_SQL,
  BOOKING_SALES_THIS_MONTH_SQL,
  IST_TODAY_SQL,
} from '../utils/metrics.js'

const router = Router()

const BOOKING_FULL_SELECT = `
  SELECT
    b.id,
    b.booking_no,
    b.idempotency_key,
    b.kind,
    b.customer_id,
    c.full_name AS customer_name,
    c.phone AS customer_phone,
    c.address AS customer_address,
    TO_CHAR(b.rent_date, 'YYYY-MM-DD') AS rent_date,
    TO_CHAR(b.due_date, 'YYYY-MM-DD') AS due_date,
    TO_CHAR(b.event_date, 'YYYY-MM-DD') AS event_date,
    b.picked_up_at,
    b.returned_at,
    b.cancelled_at,
    b.cancel_reason,
    b.discount,
    b.deposit_amount,
    b.late_fee_per_day,
    b.late_fee_charged,
    b.notes,
    b.status,
    b.created_at,
    b.updated_at,
    row_to_json(c.*) AS customer,
    row_to_json(bf.*) AS financials,
    COALESCE((
      SELECT json_agg(
        json_build_object(
          'id', bi.id,
          'booking_id', bi.booking_id,
          'piece_id', bi.piece_id,
          'item_kind', bi.item_kind,
          'rent_price', bi.rent_price,
          'status', bi.status,
          'rent_date', TO_CHAR(bi.rent_date, 'YYYY-MM-DD'),
          'due_date', TO_CHAR(bi.due_date, 'YYYY-MM-DD'),
          'condition_on_return', bi.condition_on_return,
          'damage_note', bi.damage_note,
          'damage_charge', bi.damage_charge,
          'piece_sku', p.sku,
          'piece_name', p.name,
          'piece_category', cat.name,
          'piece_size', p.size,
          'photo_key', p.photo_key,
          'legacy_photo_url', p.legacy_photo_url
        )
        ORDER BY bi.created_at ASC
      )
      FROM booking_items bi
      JOIN pieces p ON p.id = bi.piece_id
      JOIN categories cat ON cat.id = p.category_id
      WHERE bi.booking_id = b.id
    ), '[]'::json) AS items
  FROM bookings b
  JOIN customers c ON c.id = b.customer_id
  JOIN booking_financials bf ON bf.booking_id = b.id
`

const PAYMENT_PURPOSES = ['rent', 'deposit', 'late_fee', 'damage', 'other']
const PAYMENT_METHODS = ['cash', 'upi', 'card', 'bank_transfer', 'other']
const PAYMENT_DIRECTIONS = ['in', 'out']
const ID_PROOF_TYPES = ['aadhaar', 'pan', 'driving_license', 'voter_id', 'passport', 'other']

const listBookingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
  search: z.string().trim().max(80).optional().default(''),
  kind: z.enum(['ALL', 'rent', 'sale', 'mixed', 'rentals']).optional().default('ALL'),
  status: z
    .enum(['ALL', 'RESERVED', 'ACTIVE', 'OVERDUE', 'RETURNED', 'COMPLETED', 'CANCELLED'])
    .optional()
    .default('ALL'),
  quickFilter: z
    .enum(['ALL', 'TODAY_PICKUPS', 'TODAY_RETURNS', 'OVERDUE', 'BALANCE_PENDING'])
    .optional()
    .default('ALL'),
  period: z.enum(['ALL', 'this_month']).optional().default('ALL'),
  deposit: z.enum(['ALL', 'held']).optional().default('ALL'),
})

const dateStringSchema = z
  .string()
  .refine(isValidIsoDate, { message: 'Date must be a valid YYYY-MM-DD date' })

const paymentInputSchema = z.object({
  direction: z.enum(PAYMENT_DIRECTIONS).optional().default('in'),
  purpose: z.enum(PAYMENT_PURPOSES),
  amount: z.coerce.number().finite().positive('Payment amount must be greater than 0'),
  method: z.enum(PAYMENT_METHODS).optional().default('cash'),
  paid_at: z.string().datetime().optional(),
  reference: z.string().trim().max(120).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  idempotency_key: z.string().trim().min(8).max(120).optional(),
})

const createBookingSchema = z
  .object({
    kind: z.enum(['rent', 'sale', 'mixed']).optional().default('sale'),
    idempotency_key: z.string().trim().min(8).max(120).optional(),

    // Legacy single-piece fields
    piece_id: z.string().uuid().optional(),
    customer_name: z.string().trim().min(1).max(200).optional(),
    customer_phone: z.string().trim().min(1).max(30).optional(),
    customer_address: z.string().trim().max(500).nullable().optional(),
    deposit_enabled: z.boolean().optional(),

    // New v2 fields
    customer_id: z.string().uuid().optional(),
    customer: z
      .object({
        full_name: z.string().trim().min(1).max(200),
        phone: z.string().trim().min(1).max(30),
        alt_phone: z.string().trim().max(30).nullable().optional(),
        address: z.string().trim().max(500).nullable().optional(),
        city: z.string().trim().max(120).nullable().optional(),
        id_proof_type: z.enum(ID_PROOF_TYPES).nullable().optional(),
        id_proof_last4: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9]{4}$/)
          .nullable()
          .optional(),
        notes: z.string().trim().max(1000).nullable().optional(),
      })
      .optional(),
    items: z
      .array(
        z.object({
          piece_id: z.string().uuid('Valid piece_id is required'),
          kind: z.enum(['rent', 'sale']).optional(),
          rent_price: z.coerce.number().finite().min(0).optional(),
          price: z.coerce.number().finite().min(0).optional(),
        })
      )
      .min(1)
      .max(50)
      .optional(),

    rent_date: dateStringSchema.optional(),
    due_date: dateStringSchema.optional(),
    event_date: dateStringSchema.nullable().optional(),
    discount: z.coerce.number().finite().min(0).optional().default(0),
    deposit_amount: z.coerce.number().finite().min(0).nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    payments: z.array(paymentInputSchema).max(20).optional().default([]),
  })
  .superRefine((data, ctx) => {
    const hasRentItem =
      Array.isArray(data.items) && data.items.length > 0
        ? data.items.some((it) => (it.kind || data.kind) === 'rent')
        : data.kind === 'rent' || data.kind === 'mixed'

    if (hasRentItem) {
      if (!data.rent_date) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rent_date'],
          message: 'Pickup date (rent_date) is required when bill includes rental items',
        })
      }
      if (!data.due_date) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['due_date'],
          message: 'Return date (due_date) is required when bill includes rental items',
        })
      }
    }
    if (data.rent_date && data.due_date && data.due_date < data.rent_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['due_date'],
        message: 'Return date cannot be before pickup date',
      })
    }
    if (!data.piece_id && (!data.items || data.items.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['items'],
        message: 'At least one garment piece is required',
      })
    }
    if (!data.customer_id && !data.customer && (!data.customer_name || !data.customer_phone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customer_name'],
        message: 'Customer name and mobile number are required',
      })
    }
    if (
      hasRentItem &&
      data.deposit_enabled === true &&
      data.deposit_amount !== undefined &&
      data.deposit_amount !== null &&
      data.deposit_amount <= 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['deposit_amount'],
        message: 'Security deposit must be greater than 0 when deposit is enabled',
      })
    }
  })

const returnBookingSchema = z
  .object({
    items: z
      .array(
        z.object({
          piece_id: z.string().uuid(),
          returned: z.boolean().optional().default(true),
          condition_on_return: z.string().trim().max(500).nullable().optional(),
          damage_note: z.string().trim().max(500).nullable().optional(),
          damage_charge: z.coerce.number().finite().min(0).optional().default(0),
        })
      )
      .max(50)
      .optional()
      .default([]),
    late_fee_override: z.coerce.number().finite().min(0).nullable().optional(),
    deposit_refund_amount: z.coerce.number().finite().min(0).optional().default(0),
    deposit_refund_method: z.enum(PAYMENT_METHODS).optional().default('cash'),
    send_to_cleaning: z.boolean().optional().default(false),
  })
  .optional()
  .default({})

const cancelBookingSchema = z
  .object({
    cancel_reason: z.string().trim().max(500).nullable().optional(),
  })
  .optional()
  .default({})

const updateBookingSchema = z
  .object({
    rent_date: dateStringSchema.optional(),
    due_date: dateStringSchema.optional(),
    event_date: dateStringSchema.nullable().optional(),
    discount: z.coerce.number().finite().min(0).optional(),
    deposit_amount: z.coerce.number().finite().min(0).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    items: z
      .array(
        z.object({
          piece_id: z.string().uuid('Valid piece_id is required'),
          kind: z.enum(['rent', 'sale']).optional(),
          item_kind: z.enum(['rent', 'sale']).optional(),
          rent_price: z.coerce.number().finite().min(0).optional(),
          price: z.coerce.number().finite().min(0).optional(),
        })
      )
      .min(1)
      .max(50)
      .optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided for update',
  })

async function fetchFullBooking(clientOrQuery, bookingId) {
  const runner =
    typeof clientOrQuery === 'function'
      ? clientOrQuery
      : (sql, params) => clientOrQuery.query(sql, params)

  const res = await runner(`${BOOKING_FULL_SELECT} WHERE b.id = $1`, [bookingId])
  return res.rows[0] || null
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { page, pageSize, search, kind, status, quickFilter, period, deposit } =
      listBookingsQuerySchema.parse(req.query)

    const conditions = []
    const params = []

    if (kind === 'rentals') {
      conditions.push(`b.kind IN ('rent', 'mixed')`)
    } else if (kind && kind !== 'ALL') {
      params.push(kind)
      conditions.push(`b.kind = $${params.length}`)
    }

    const trimmedSearch = search.trim()
    if (trimmedSearch) {
      params.push(`%${escapeLikePattern(trimmedSearch)}%`)
      const idx = params.length
      const digitsOnly = trimmedSearch.replace(/\D/g, '')
      let phoneDigitsClause = ''
      if (digitsOnly.length >= 3) {
        params.push(`%${escapeLikePattern(digitsOnly)}%`)
        const digitsIdx = params.length
        phoneDigitsClause = ` OR regexp_replace(c.phone, '[^0-9]', '', 'g') LIKE $${digitsIdx} ESCAPE '\\'`
      }
      conditions.push(
        `(c.full_name ILIKE $${idx} ESCAPE '\\' OR c.phone ILIKE $${idx} ESCAPE '\\'${phoneDigitsClause} OR b.booking_no ILIKE $${idx} ESCAPE '\\' OR EXISTS (
          SELECT 1 FROM booking_items bi_s
          JOIN pieces p_s ON p_s.id = bi_s.piece_id
          WHERE bi_s.booking_id = b.id AND p_s.sku ILIKE $${idx} ESCAPE '\\'
        ))`
      )
    }

    if (quickFilter === 'TODAY_PICKUPS') {
      conditions.push(
        `b.kind IN ('rent', 'mixed') AND b.status IN ('reserved', 'active') AND b.rent_date = ${IST_TODAY_SQL}`
      )
    } else if (quickFilter === 'TODAY_RETURNS') {
      conditions.push(
        `b.kind IN ('rent', 'mixed') AND b.status IN ('reserved', 'active') AND b.due_date = ${IST_TODAY_SQL}`
      )
    } else if (quickFilter === 'OVERDUE') {
      conditions.push(`(${BOOKING_OVERDUE_RENTAL_SQL})`)
    } else if (quickFilter === 'BALANCE_PENDING') {
      conditions.push(`b.status <> 'cancelled' AND bf.balance_due > 0`)
    }

    if (status === 'RESERVED') {
      conditions.push(`b.status = 'reserved'`)
    } else if (status === 'ACTIVE') {
      // Matches dashboard activeRentals metric (all active rentals, including overdue)
      conditions.push(`b.status = 'active'`)
    } else if (status === 'OVERDUE') {
      conditions.push(`(${BOOKING_OVERDUE_RENTAL_SQL})`)
    } else if (status === 'RETURNED') {
      conditions.push(`b.status = 'returned'`)
    } else if (status === 'COMPLETED') {
      conditions.push(`b.status = 'completed'`)
    } else if (status === 'CANCELLED') {
      conditions.push(`b.status = 'cancelled'`)
    }

    if (period === 'this_month') {
      if (kind === 'sale') {
        conditions.push(`(${BOOKING_SALES_THIS_MONTH_SQL})`)
      } else {
        conditions.push(
          `b.rent_date >= date_trunc('month', ${IST_TODAY_SQL})::date AND b.rent_date < (date_trunc('month', ${IST_TODAY_SQL}) + interval '1 month')::date`
        )
      }
    }

    if (deposit === 'held') {
      conditions.push(`(${BOOKING_DEPOSIT_HELD_SQL})`)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const offset = (page - 1) * pageSize
    const orderClause =
      status === 'OVERDUE' && quickFilter === 'ALL'
        ? `ORDER BY b.due_date ASC, b.created_at DESC`
        : `ORDER BY b.created_at DESC`

    const [summaryResult, countsResult, dataResult] = await Promise.all([
      query(
        `SELECT
           COUNT(*)::int AS count,
           COALESCE(SUM(bf.charges_total) FILTER (WHERE b.status <> 'cancelled'), 0)::numeric(10, 2) AS total_charges,
           COALESCE(SUM(bf.deposit_held), 0)::numeric(10, 2) AS total_deposit_held
         FROM bookings b
         JOIN customers c ON c.id = b.customer_id
         JOIN booking_financials bf ON bf.booking_id = b.id
         ${whereClause}`,
        params
      ),
      query(
        `SELECT
           COUNT(*) FILTER (
             WHERE b.kind IN ('rent', 'mixed')
               AND b.status IN ('reserved', 'active')
               AND b.rent_date = ${IST_TODAY_SQL}
           )::int AS today_pickups,
           COUNT(*) FILTER (
             WHERE b.kind IN ('rent', 'mixed')
               AND b.status IN ('reserved', 'active')
               AND b.due_date = ${IST_TODAY_SQL}
           )::int AS today_returns,
           COUNT(*) FILTER (
             WHERE ${BOOKING_OVERDUE_RENTAL_SQL}
           )::int AS overdue,
           COUNT(*) FILTER (
             WHERE b.status <> 'cancelled' AND bf.balance_due > 0
           )::int AS balance_pending
         FROM bookings b
         JOIN booking_financials bf ON bf.booking_id = b.id`
      ),
      query(
        `${BOOKING_FULL_SELECT}
         ${whereClause}
         ${orderClause}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, pageSize, offset]
      ),
    ])

    const summaryRow = summaryResult.rows[0]
    const countsRow = countsResult.rows[0]
    return res.status(200).json({
      data: dataResult.rows.map(formatBooking),
      count: summaryRow?.count ?? 0,
      summary: {
        totalCharges: Number(summaryRow?.total_charges ?? 0),
        totalDepositHeld: Number(summaryRow?.total_deposit_held ?? 0),
      },
      counts: {
        todayPickups: countsRow?.today_pickups ?? 0,
        todayReturns: countsRow?.today_returns ?? 0,
        overdue: countsRow?.overdue ?? 0,
        balancePending: countsRow?.balance_pending ?? 0,
      },
    })
  })
)

router.get(
  '/overdue',
  asyncHandler(async (_req, res) => {
    const result = await query(
      `${BOOKING_FULL_SELECT}
       WHERE ${BOOKING_OVERDUE_RENTAL_SQL}
       ORDER BY b.due_date ASC, b.created_at DESC`
    )

    return res.status(200).json({
      data: result.rows.map(formatBooking),
    })
  })
)

router.get(
  '/by-piece/:pieceId',
  asyncHandler(async (req, res) => {
    const pieceId = assertUuid(req.params.pieceId, 'pieceId')
    const result = await query(
      `${BOOKING_FULL_SELECT}
       WHERE EXISTS (
         SELECT 1 FROM booking_items bi_filter
         WHERE bi_filter.booking_id = b.id AND bi_filter.piece_id = $1
       )
       ORDER BY b.created_at DESC`,
      [pieceId]
    )

    return res.status(200).json({
      data: result.rows.map(formatBooking),
    })
  })
)

router.get(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    const bookingId = assertUuid(req.params.id, 'booking id')
    const bookingExists = await query(`SELECT id FROM bookings WHERE id = $1`, [bookingId])
    if (bookingExists.rows.length === 0) {
      throw new AppError(404, 'Booking not found')
    }

    const paymentsRes = await query(
      `SELECT *
       FROM payments
       WHERE booking_id = $1
       ORDER BY paid_at DESC, created_at DESC`,
      [bookingId]
    )

    return res.status(200).json({ data: paymentsRes.rows.map(formatPayment) })
  })
)

router.post(
  '/:id/payments',
  asyncHandler(async (req, res) => {
    const bookingId = assertUuid(req.params.id, 'booking id')
    const payload = paymentInputSchema.parse(req.body)

    const result = await withTransaction(async (client) => {
      const bookingRes = await client.query(
        `SELECT id, booking_no, kind, status FROM bookings WHERE id = $1 FOR UPDATE`,
        [bookingId]
      )
      if (bookingRes.rows.length === 0) {
        throw new AppError(404, 'Booking not found')
      }
      const booking = bookingRes.rows[0]
      if (booking.status === 'cancelled') {
        throw new AppError(409, 'Payments cannot be recorded on a cancelled bill.')
      }

      const idempotencyRef = payload.idempotency_key
        ? `idem:${payload.idempotency_key}`
        : payload.reference ?? null

      if (payload.idempotency_key) {
        const existingRes = await client.query(
          `SELECT * FROM payments WHERE booking_id = $1 AND reference = $2 LIMIT 1`,
          [bookingId, idempotencyRef]
        )
        if (existingRes.rows.length > 0) {
          const full = await fetchFullBooking(client, bookingId)
          return {
            payment: formatPayment(existingRes.rows[0]),
            booking: formatBooking(full),
            replayed: true,
          }
        }
      }

      const finRes = await client.query(
        `SELECT charges_total, paid_in_charges, balance_due, deposit_expected, deposit_held
         FROM booking_financials
         WHERE booking_id = $1`,
        [bookingId]
      )
      const fin = finRes.rows[0] || {}
      const balanceDue = Number(fin.balance_due ?? 0)
      const paidInCharges = Number(fin.paid_in_charges ?? 0)
      const depositExpected = Number(fin.deposit_expected ?? 0)
      const depositHeld = Number(fin.deposit_held ?? 0)
      const amount = Number(payload.amount)

      if (payload.direction === 'in' && payload.purpose !== 'deposit') {
        if (balanceDue <= 0) {
          throw new AppError(422, 'No balance due remains on this bill.')
        }
        if (amount > balanceDue + 0.001) {
          throw new AppError(
            422,
            `Payment amount (₹${amount.toLocaleString('en-IN')}) cannot exceed the remaining balance due (₹${balanceDue.toLocaleString('en-IN')}).`
          )
        }
      } else if (payload.direction === 'in' && payload.purpose === 'deposit') {
        if (booking.kind === 'sale') {
          throw new AppError(422, 'Security deposit payments are only allowed on rentals.')
        }
        const pendingDeposit = Math.max(0, Number((depositExpected - depositHeld).toFixed(2)))
        if (amount > pendingDeposit + 0.001) {
          throw new AppError(
            422,
            `Deposit payment (₹${amount.toLocaleString('en-IN')}) exceeds pending security deposit (₹${pendingDeposit.toLocaleString('en-IN')}).`
          )
        }
      } else if (payload.direction === 'out' && payload.purpose === 'deposit') {
        if (amount > depositHeld + 0.001) {
          throw new AppError(
            422,
            `Deposit refund (₹${amount.toLocaleString('en-IN')}) cannot exceed held deposit (₹${depositHeld.toLocaleString('en-IN')}).`
          )
        }
      } else if (payload.direction === 'out' && payload.purpose !== 'deposit') {
        if (amount > paidInCharges + 0.001) {
          throw new AppError(
            422,
            `Refund (₹${amount.toLocaleString('en-IN')}) cannot exceed paid charges (₹${paidInCharges.toLocaleString('en-IN')}).`
          )
        }
      }

      const insertRes = await client.query(
        `INSERT INTO payments (
           booking_id, direction, purpose, amount, method, paid_at, reference, note
         )
         VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()), $7, $8)
         RETURNING *`,
        [
          bookingId,
          payload.direction,
          payload.purpose,
          amount,
          payload.method,
          payload.paid_at ?? null,
          idempotencyRef,
          payload.note ?? null,
        ]
      )

      const createdPayment = formatPayment(insertRes.rows[0])

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'payment',
        entity: 'booking',
        entityId: bookingId,
        details: {
          booking_no: booking.booking_no,
          payment_id: createdPayment.id,
          direction: createdPayment.direction,
          purpose: createdPayment.purpose,
          amount: createdPayment.amount,
          method: createdPayment.method,
        },
      })

      const full = await fetchFullBooking(client, bookingId)
      return {
        payment: createdPayment,
        booking: formatBooking(full),
        replayed: false,
      }
    })

    return res.status(result.replayed ? 200 : 201).json({
      data: result.payment,
      booking: result.booking,
    })
  })
)

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = assertUuid(req.params.id, 'booking id')
    const booking = await fetchFullBooking(query, id)

    if (!booking) {
      throw new AppError(404, 'Booking not found')
    }

    const paymentsRes = await query(
      `SELECT * FROM payments WHERE booking_id = $1 ORDER BY paid_at DESC, created_at DESC`,
      [id]
    )

    return res.status(200).json({
      data: formatBooking({ ...booking, payments: paymentsRes.rows }),
    })
  })
)

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const payload = createBookingSchema.parse(req.body)
    const fallbackKind = payload.kind === 'rent' ? 'rent' : 'sale'

    const rawItems = payload.items
      ? payload.items
      : [{ piece_id: payload.piece_id, kind: fallbackKind }]

    const requestedItems = rawItems.map((item) => ({
      ...item,
      itemKind: item.kind || fallbackKind,
    }))

    const rentItems = requestedItems.filter((item) => item.itemKind === 'rent')
    const saleItems = requestedItems.filter((item) => item.itemKind === 'sale')
    const hasRent = rentItems.length > 0
    const hasSale = saleItems.length > 0
    const bookingKind = hasRent && hasSale ? 'mixed' : hasRent ? 'rent' : 'sale'

    const pieceIds = requestedItems.map((i) => i.piece_id)
    if (new Set(pieceIds).size !== pieceIds.length) {
      throw new AppError(400, 'Duplicate piece_id in bill items')
    }

    const rentPieceIds = rentItems.map((i) => i.piece_id).sort()
    const salePieceIds = saleItems.map((i) => i.piece_id).sort()

    let effectiveRentDate = payload.rent_date || null
    let effectiveDueDate = payload.due_date || null

    let result
    try {
      result = await withTransaction(async (client) => {
        // 0. Idempotency guard against duplicate submissions / double clicks
        if (payload.idempotency_key) {
          const existingIdempRes = await client.query(
            `SELECT id FROM bookings WHERE idempotency_key = $1`,
            [payload.idempotency_key]
          )
          if (existingIdempRes.rows.length > 0) {
            const existingFull = await fetchFullBooking(client, existingIdempRes.rows[0].id)
            return { booking: formatBooking(existingFull), idempotentReplay: true }
          }
        }

        // 1. Resolve customer (existing customer_id or find-or-create by normalized phone)
        let customerId = payload.customer_id || null
        if (customerId) {
          const custRes = await client.query(
            `SELECT id, archived_at FROM customers WHERE id = $1 FOR UPDATE`,
            [customerId]
          )
          if (custRes.rows.length === 0) {
            throw new AppError(404, 'Customer not found')
          }
          if (custRes.rows[0].archived_at !== null) {
            throw new AppError(409, 'Cannot create booking for an archived customer.')
          }
        } else {
          const custInput = payload.customer
            ? {
                ...payload.customer,
                alt_phone: payload.customer.alt_phone?.trim()
                  ? normalizePhone(payload.customer.alt_phone)
                  : null,
              }
            : {
                full_name: payload.customer_name,
                phone: payload.customer_phone,
                address: payload.customer_address || null,
              }
          const normalizedPhone = normalizePhone(custInput.phone)
          const { row: resolvedCust } = await upsertActiveCustomerByPhone(
            client,
            custInput,
            normalizedPhone
          )
          customerId = resolvedCust.id
        }

        // 2. Lock all requested pieces in deterministic UUID order
        const sortedPieceIds = [...pieceIds].sort()
        const piecesRes = await client.query(
          `SELECT id, name, rent_price, sale_price, sale_discount, default_deposit,
                  available_for_rent, available_for_sale, listing_type, stock_quantity,
                  is_sold_out, operational_status, archived_at
           FROM pieces
           WHERE id = ANY($1::uuid[])
           ORDER BY id ASC
           FOR UPDATE`,
          [sortedPieceIds]
        )

        const pieceMap = new Map(piecesRes.rows.map((p) => [p.id, p]))
        const resolvedItemPrices = new Map()

        for (const reqItem of requestedItems) {
          const p = pieceMap.get(reqItem.piece_id)
          if (!p) {
            throw new AppError(404, 'Garment piece not found')
          }
          if (p.archived_at !== null) {
            throw new AppError(409, `Piece "${p.name}" is archived and cannot be billed.`)
          }
          const stockQty = Number(p.stock_quantity ?? (p.is_sold_out ? 0 : 1))
          if (p.is_sold_out || stockQty <= 0) {
            throw new AppError(
              409,
              reqItem.itemKind === 'sale'
                ? `Piece "${p.name}" is already sold out.`
                : `Piece "${p.name}" is sold out and cannot be rented.`
            )
          }
          if (p.operational_status !== 'active') {
            throw new AppError(
              409,
              `Piece "${p.name}" is currently ${p.operational_status.replace('_', ' ')} and cannot be billed.`
            )
          }

          const canSell =
            p.available_for_sale !== undefined
              ? Boolean(p.available_for_sale)
              : p.listing_type === 'sale' || p.listing_type === 'both'
          const canRent =
            p.available_for_rent !== undefined
              ? Boolean(p.available_for_rent)
              : p.listing_type === 'rent' || p.listing_type === 'both'

          if (reqItem.itemKind === 'sale') {
            if (!canSell) {
              throw new AppError(422, `Piece "${p.name}" is not listed for sale.`)
            }
            const defaultNetSale =
              Number(p.sale_price ?? 0) > 0
                ? Math.max(0, Number(p.sale_price ?? 0) - Number(p.sale_discount ?? 0)) ||
                  Number(p.sale_price ?? 0)
                : 0
            const salePrice =
              reqItem.price !== undefined
                ? Number(reqItem.price)
                : reqItem.rent_price !== undefined
                  ? Number(reqItem.rent_price)
                  : defaultNetSale
            if (!(salePrice > 0)) {
              throw new AppError(422, `Set the sale price for "${p.name}" first`)
            }
            resolvedItemPrices.set(reqItem.piece_id, Number(salePrice.toFixed(2)))
          } else {
            if (!canRent) {
              throw new AppError(422, `Piece "${p.name}" is not listed for rent.`)
            }
            const rentPrice =
              reqItem.rent_price !== undefined
                ? Number(reqItem.rent_price)
                : reqItem.price !== undefined
                  ? Number(reqItem.price)
                  : Number(p.rent_price ?? 0)
            if (!(rentPrice > 0)) {
              throw new AppError(422, `Set the rent price for "${p.name}" first`)
            }
            resolvedItemPrices.set(reqItem.piece_id, Number(rentPrice.toFixed(2)))
          }
        }

        // Verify server-side totals & payments before locking inventory state
        const subtotal = Number(
          requestedItems
            .reduce((sum, item) => sum + (resolvedItemPrices.get(item.piece_id) || 0), 0)
            .toFixed(2)
        )
        const discount = Number(Number(payload.discount ?? 0).toFixed(2))
        if (discount > subtotal) {
          throw new AppError(422, 'Discount cannot exceed item subtotal.')
        }
        const chargesTotal = Number((subtotal - discount).toFixed(2))

        let chargePaidIn = 0
        let depositPaidIn = 0
        for (const pmt of payload.payments || []) {
          const signedAmt = pmt.direction === 'out' ? -Number(pmt.amount) : Number(pmt.amount)
          if (pmt.purpose === 'deposit') {
            depositPaidIn += signedAmt
          } else {
            chargePaidIn += signedAmt
          }
        }
        chargePaidIn = Number(chargePaidIn.toFixed(2))
        depositPaidIn = Number(depositPaidIn.toFixed(2))

        if (chargePaidIn > chargesTotal) {
          throw new AppError(
            422,
            'Advance payment cannot exceed bill total after discount.'
          )
        }
        if (!hasRent && depositPaidIn > 0) {
          throw new AppError(
            422,
            'Security deposit payment is only allowed when the bill includes rental items.'
          )
        }

        // Ensure sale items have capacity free from existing active/reserved rentals
        if (salePieceIds.length > 0) {
          const openRentalRes = await client.query(
            `SELECT
               bi.piece_id,
               b.booking_no,
               TO_CHAR(bi.rent_date, 'YYYY-MM-DD') AS rent_date,
               TO_CHAR(bi.due_date, 'YYYY-MM-DD') AS due_date
             FROM booking_items bi
             JOIN bookings b ON b.id = bi.booking_id
             WHERE bi.piece_id = ANY($1::uuid[])
               AND bi.status IN ('reserved', 'picked_up')
             ORDER BY bi.rent_date ASC`,
            [salePieceIds]
          )
          const openByPiece = new Map()
          for (const r of openRentalRes.rows) {
            if (!openByPiece.has(r.piece_id)) {
              openByPiece.set(r.piece_id, [])
            }
            openByPiece.get(r.piece_id).push(r)
          }
          for (const pid of salePieceIds) {
            const p = pieceMap.get(pid)
            const conflicts = openByPiece.get(pid) || []
            const stockQty = Number(p.stock_quantity ?? 1)
            if (conflicts.length >= stockQty) {
              const c = conflicts[0]
              throw new AppError(
                409,
                `Piece "${p.name}" has an open rental booking (${c.booking_no}: ${c.rent_date} to ${c.due_date}) and cannot be sold.`
              )
            }
          }
        }

        // 3. Determine IST today & shop settings
        const dateStateRes = await client.query(
          `SELECT
             TO_CHAR((now() AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS today_str,
             s.late_fee_per_day AS raw_late_fee_per_day
           FROM (SELECT 1 AS id) anchor
           LEFT JOIN shop_settings s ON s.id = anchor.id`
        )
        const dateStateRow = dateStateRes.rows[0]
        const todayStr = dateStateRow.today_str

        let bookingStatus
        let rentItemStatus
        let depositAmount = 0
        let lateFeePerDaySnapshot = 0

        if (!hasRent) {
          effectiveRentDate = payload.rent_date || todayStr
          effectiveDueDate = payload.due_date || effectiveRentDate
          if (effectiveDueDate < effectiveRentDate) {
            throw new AppError(400, 'due_date cannot be before rent_date')
          }
          bookingStatus = 'completed'
          rentItemStatus = 'sold'
          depositAmount = 0
          lateFeePerDaySnapshot = 0
        } else {
          if (dateStateRow.raw_late_fee_per_day === null || dateStateRow.raw_late_fee_per_day === undefined) {
            console.warn(
              JSON.stringify({
                level: 'warn',
                event: 'shop_settings_missing',
                requestId: req.requestId,
                fallbackLateFeePerDay: 0,
              })
            )
          }
          lateFeePerDaySnapshot = Number(dateStateRow.raw_late_fee_per_day ?? 0)
          effectiveRentDate = payload.rent_date
          effectiveDueDate = payload.due_date

          const startsImmediately = effectiveRentDate <= todayStr
          bookingStatus = startsImmediately ? 'active' : 'reserved'
          rentItemStatus = startsImmediately ? 'picked_up' : 'reserved'

          if (payload.deposit_enabled === false) {
            depositAmount = 0
          } else if (payload.deposit_amount !== undefined && payload.deposit_amount !== null) {
            depositAmount = Number(payload.deposit_amount)
          } else {
            depositAmount = rentItems.reduce(
              (sum, reqItem) => sum + Number(pieceMap.get(reqItem.piece_id)?.default_deposit ?? 0),
              0
            )
          }
        }

        depositAmount = Number(depositAmount.toFixed(2))
        if (depositPaidIn > 0 && depositAmount <= 0) {
          throw new AppError(422, 'Security deposit amount must be set to record a deposit payment.')
        }
        if (depositPaidIn > depositAmount) {
          throw new AppError(422, 'Collected deposit cannot exceed security deposit amount.')
        }

        // Enforce stock-aware rental date capacity while pieces are locked FOR UPDATE
        if (rentPieceIds.length > 0) {
          await assertRentalCapacity(
            client,
            rentPieceIds.map((id) => pieceMap.get(id)),
            effectiveRentDate,
            effectiveDueDate
          )
        }

        // 4. Insert booking
        const insertBookingRes = await client.query(
          `INSERT INTO bookings (
             customer_id, idempotency_key, kind, status, rent_date, due_date, event_date,
             picked_up_at, discount, deposit_amount, late_fee_per_day, notes
           )
           VALUES (
             $1, $2, $3, $4, $5, $6, $7,
             CASE WHEN $4 = 'active' THEN now() ELSE NULL END,
             $8, $9, $10, $11
           )
           RETURNING id, booking_no`,
          [
            customerId,
            payload.idempotency_key ?? null,
            bookingKind,
            bookingStatus,
            effectiveRentDate,
            effectiveDueDate,
            payload.event_date ?? null,
            discount,
            depositAmount,
            lateFeePerDaySnapshot,
            payload.notes ?? null,
          ]
        )

        const bookingId = insertBookingRes.rows[0].id

        // 5. Insert booking_items (supporting mixed rent & sale items in the same bill)
        for (const item of requestedItems) {
          const itemPrice = resolvedItemPrices.get(item.piece_id)
          const isItemSale = item.itemKind === 'sale'
          const itemStatus = isItemSale ? 'sold' : rentItemStatus
          const itemRentDate = isItemSale ? todayStr : effectiveRentDate
          const itemDueDate = isItemSale ? todayStr : effectiveDueDate

          await client.query(
            `INSERT INTO booking_items (
               booking_id, piece_id, item_kind, rent_price, status, rent_date, due_date
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [
              bookingId,
              item.piece_id,
              item.itemKind,
              itemPrice,
              itemStatus,
              itemRentDate,
              itemDueDate,
            ]
          )
        }

        if (salePieceIds.length > 0) {
          await client.query(
            `UPDATE pieces
             SET stock_quantity = GREATEST(0, stock_quantity - 1),
                 is_sold_out = (GREATEST(0, stock_quantity - 1) <= 0)
             WHERE id = ANY($1::uuid[])`,
            [salePieceIds]
          )
        }

        // 6. Insert optional initial payments
        for (const pmt of payload.payments || []) {
          await client.query(
            `INSERT INTO payments (
               booking_id, direction, purpose, amount, method, paid_at, reference, note
             )
             VALUES ($1, $2, $3, $4, $5, COALESCE($6::timestamptz, now()), $7, $8)`,
            [
              bookingId,
              pmt.direction,
              pmt.purpose,
              pmt.amount,
              pmt.method,
              pmt.paid_at ?? null,
              pmt.reference ?? null,
              pmt.note ?? null,
            ]
          )
        }

        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: 'create',
          entity: 'booking',
          entityId: bookingId,
          details: {
            booking_no: insertBookingRes.rows[0].booking_no,
            kind: bookingKind,
            status: bookingStatus,
            piece_ids: pieceIds,
            sale_piece_ids: salePieceIds,
            rent_piece_ids: rentPieceIds,
            rent_date: effectiveRentDate,
            due_date: effectiveDueDate,
            subtotal,
            discount,
            deposit_amount: depositAmount,
          },
        })

        const full = await fetchFullBooking(client, bookingId)
        return { booking: formatBooking(full), idempotentReplay: false }
      })
    } catch (err) {
      if (
        err?.code === '23505' &&
        payload.idempotency_key &&
        String(err?.constraint || '').includes('idempotency')
      ) {
        const replayRes = await query(
          `SELECT id FROM bookings WHERE idempotency_key = $1`,
          [payload.idempotency_key]
        )
        if (replayRes.rows.length > 0) {
          const fullReplay = await fetchFullBooking(query, replayRes.rows[0].id)
          return res.status(200).json({ data: formatBooking(fullReplay), idempotent_replay: true })
        }
      }
      await throwConflictFromExclusionError(
        err,
        rentPieceIds.length > 0 ? rentPieceIds : pieceIds,
        effectiveRentDate || payload.rent_date,
        effectiveDueDate || payload.due_date
      )
    }

    return res.status(result.idempotentReplay ? 200 : 201).json({
      data: result.booking,
      ...(result.idempotentReplay ? { idempotent_replay: true } : {}),
    })
  })
)

router.post(
  '/:id/pickup',
  asyncHandler(async (req, res) => {
    const bookingId = assertUuid(req.params.id, 'booking id')

    const updated = await withTransaction(async (client) => {
      const bookingRes = await client.query(
        `SELECT id, booking_no, kind, status FROM bookings WHERE id = $1 FOR UPDATE`,
        [bookingId]
      )
      if (bookingRes.rows.length === 0) {
        throw new AppError(404, 'Booking not found')
      }
      if (bookingRes.rows[0].kind === 'sale') {
        throw new AppError(400, 'Pickup is not applicable to sale orders')
      }
      if (bookingRes.rows[0].status !== 'reserved') {
        throw new AppError(
          409,
          `Only reserved bookings can be picked up (current status: ${bookingRes.rows[0].status}).`
        )
      }

      const itemsRes = await client.query(
        `SELECT bi.id, bi.piece_id, p.name, p.operational_status, p.archived_at
         FROM booking_items bi
         JOIN pieces p ON p.id = bi.piece_id
         WHERE bi.booking_id = $1 AND bi.item_kind = 'rent' AND bi.status = 'reserved'
         ORDER BY bi.piece_id ASC
         FOR UPDATE OF bi, p`,
        [bookingId]
      )

      for (const item of itemsRes.rows) {
        if (item.archived_at !== null || item.operational_status !== 'active') {
          throw new AppError(
            409,
            `Piece "${item.name}" is not operationally active for pickup.`
          )
        }
      }

      await client.query(
        `UPDATE bookings SET status = 'active', picked_up_at = now() WHERE id = $1`,
        [bookingId]
      )
      await client.query(
        `UPDATE booking_items SET status = 'picked_up' WHERE booking_id = $1 AND item_kind = 'rent' AND status = 'reserved'`,
        [bookingId]
      )

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'pickup',
        entity: 'booking',
        entityId: bookingId,
        details: { booking_no: bookingRes.rows[0].booking_no },
      })

      const full = await fetchFullBooking(client, bookingId)
      return formatBooking(full)
    })

    return res.status(200).json({ data: updated })
  })
)

router.post(
  '/:id/return',
  asyncHandler(async (req, res) => {
    const bookingId = assertUuid(req.params.id, 'booking id')
    const payload = returnBookingSchema.parse(req.body ?? {})

    const returnedBooking = await withTransaction(async (client) => {
      const bookingRes = await client.query(
        `SELECT
           b.id,
           b.booking_no,
           b.kind,
           b.status,
           b.due_date,
           b.late_fee_per_day,
           GREATEST(0, ((now() AT TIME ZONE 'Asia/Kolkata')::date - b.due_date))::int AS overdue_days
         FROM bookings b
         WHERE b.id = $1
         FOR UPDATE`,
        [bookingId]
      )

      if (bookingRes.rows.length === 0) {
        throw new AppError(404, 'Booking not found')
      }

      const booking = bookingRes.rows[0]
      if (booking.kind === 'sale') {
        throw new AppError(400, 'Return is not applicable to sale orders')
      }
      if (booking.status === 'returned') {
        throw new AppError(409, 'Booking has already been returned')
      }
      if (booking.status !== 'active') {
        throw new AppError(
          409,
          `Only active bookings can be marked as returned (current status: ${booking.status}).`
        )
      }

      const itemsRes = await client.query(
        `SELECT bi.id, bi.piece_id, bi.status, p.name
         FROM booking_items bi
         JOIN pieces p ON p.id = bi.piece_id
         WHERE bi.booking_id = $1 AND bi.item_kind = 'rent' AND bi.status <> 'cancelled'
         ORDER BY bi.piece_id ASC
         FOR UPDATE OF bi, p`,
        [bookingId]
      )

      const allRentByPiece = new Map(itemsRes.rows.map((r) => [r.piece_id, r]))
      const openRentItems = itemsRes.rows.filter((r) => r.status === 'picked_up')
      if (openRentItems.length === 0) {
        throw new AppError(409, 'All rental items on this booking have already been returned.')
      }

      let targetReturnRows = []
      const payloadItems = Array.isArray(payload.items) ? payload.items : []
      const itemUpdatesByPiece = new Map(payloadItems.map((it) => [it.piece_id, it]))

      if (payloadItems.length > 0) {
        for (const reqItem of payloadItems) {
          const existing = allRentByPiece.get(reqItem.piece_id)
          if (!existing) {
            throw new AppError(400, 'Requested piece does not belong to this booking.')
          }
          if (reqItem.returned !== false) {
            if (existing.status === 'returned') {
              throw new AppError(
                409,
                `Piece "${existing.name}" has already been marked returned.`
              )
            }
            if (existing.status === 'picked_up') {
              targetReturnRows.push(existing)
            }
          }
        }
        if (targetReturnRows.length === 0) {
          throw new AppError(400, 'Select at least one item to mark returned.')
        }
      } else {
        targetReturnRows = openRentItems
      }

      const remainingOpenCount = openRentItems.length - targetReturnRows.length

      const settingsRes = await client.query(
        `SELECT late_fee_grace_days FROM shop_settings WHERE id = 1`
      )
      const graceDays = Number(settingsRes.rows[0]?.late_fee_grace_days ?? 0)
      const overdueDays = Number(booking.overdue_days ?? 0)
      const chargeableDays = Math.max(0, overdueDays - graceDays)
      const computedLateFee = Number(
        (chargeableDays * Number(booking.late_fee_per_day || 0)).toFixed(2)
      )

      let finalLateFee = Number(booking.late_fee_charged || 0)
      if (payload.late_fee_override !== undefined && payload.late_fee_override !== null) {
        finalLateFee = Number(payload.late_fee_override)
      } else if (remainingOpenCount === 0) {
        finalLateFee = computedLateFee
      }

      const refundAmt = Number(payload.deposit_refund_amount || 0)
      if (refundAmt > 0) {
        const finRes = await client.query(
          `SELECT deposit_held FROM booking_financials WHERE booking_id = $1`,
          [bookingId]
        )
        const depositHeld = Number(finRes.rows[0]?.deposit_held ?? 0)
        if (refundAmt > depositHeld + 0.001) {
          throw new AppError(
            422,
            `Deposit refund (₹${refundAmt.toLocaleString('en-IN')}) cannot exceed held deposit (₹${depositHeld.toLocaleString('en-IN')}).`
          )
        }
      }

      if (remainingOpenCount === 0) {
        await client.query(
          `UPDATE bookings
           SET status = 'returned',
               returned_at = now(),
               late_fee_charged = $2
           WHERE id = $1`,
          [bookingId, finalLateFee]
        )
      } else {
        await client.query(
          `UPDATE bookings
           SET late_fee_charged = $2
           WHERE id = $1`,
          [bookingId, finalLateFee]
        )
      }

      for (const dbItem of targetReturnRows) {
        const itemPatch = itemUpdatesByPiece.get(dbItem.piece_id)
        await client.query(
          `UPDATE booking_items
           SET status = 'returned',
               condition_on_return = COALESCE($2, condition_on_return),
               damage_note = COALESCE($3, damage_note),
               damage_charge = COALESCE($4, damage_charge)
           WHERE id = $1`,
          [
            dbItem.id,
            itemPatch?.condition_on_return ?? null,
            itemPatch?.damage_note ?? null,
            itemPatch?.damage_charge ?? 0,
          ]
        )
      }

      const returnedPieceIds = targetReturnRows.map((r) => r.piece_id)
      if (payload.send_to_cleaning && returnedPieceIds.length > 0) {
        await client.query(
          `UPDATE pieces SET operational_status = 'in_cleaning' WHERE id = ANY($1::uuid[])`,
          [returnedPieceIds]
        )
      }

      if (refundAmt > 0) {
        await client.query(
          `INSERT INTO payments (
             booking_id, direction, purpose, amount, method, note
           )
           VALUES ($1, 'out', 'deposit', $2, $3, 'Deposit refund on return')`,
          [bookingId, refundAmt, payload.deposit_refund_method]
        )
      }

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'return',
        entity: 'booking',
        entityId: bookingId,
        details: {
          booking_no: booking.booking_no,
          overdue_days: overdueDays,
          late_fee_charged: finalLateFee,
          returned_piece_ids: returnedPieceIds,
          remaining_open_items: remainingOpenCount,
          damage_charges: targetReturnRows.map((r) => ({
            piece_id: r.piece_id,
            damage_charge: Number(itemUpdatesByPiece.get(r.piece_id)?.damage_charge ?? 0),
          })),
          send_to_cleaning: Boolean(payload.send_to_cleaning),
          deposit_refund_amount: refundAmt,
        },
      })

      await syncOrCreateInvoice(client, bookingId, {
        createIfMissing: false,
        actor: req.user?.email || 'owner',
      })

      const full = await fetchFullBooking(client, bookingId)
      return formatBooking(full)
    })

    return res.status(200).json({ data: returnedBooking })
  })
)

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const bookingId = assertUuid(req.params.id, 'booking id')
    const payload = cancelBookingSchema.parse(req.body ?? {})

    const cancelled = await withTransaction(async (client) => {
      const bookingRes = await client.query(
        `SELECT id, booking_no, kind, status FROM bookings WHERE id = $1 FOR UPDATE`,
        [bookingId]
      )
      if (bookingRes.rows.length === 0) {
        throw new AppError(404, 'Booking not found')
      }
      const current = bookingRes.rows[0]
      if (current.kind === 'sale') {
        if (current.status !== 'completed') {
          throw new AppError(
            409,
            `Only completed sale orders can be cancelled (current status: ${current.status}).`
          )
        }
        const saleItemsRes = await client.query(
          `SELECT bi.piece_id
           FROM booking_items bi
           JOIN pieces p ON p.id = bi.piece_id
           WHERE bi.booking_id = $1 AND bi.status = 'sold'
           ORDER BY bi.piece_id ASC
           FOR UPDATE OF bi, p`,
          [bookingId]
        )
        const soldPieceIds = saleItemsRes.rows.map((r) => r.piece_id)

        await client.query(
          `UPDATE bookings
           SET status = 'cancelled',
               cancelled_at = now(),
               cancel_reason = $2
           WHERE id = $1`,
          [bookingId, payload.cancel_reason ?? null]
        )
        await client.query(
          `UPDATE booking_items SET status = 'cancelled' WHERE booking_id = $1`,
          [bookingId]
        )
        if (soldPieceIds.length > 0) {
          await client.query(
            `UPDATE pieces
             SET stock_quantity = stock_quantity + 1,
                 is_sold_out = false
             WHERE id = ANY($1::uuid[])`,
            [soldPieceIds]
          )
        }

        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: 'cancel',
          entity: 'booking',
          entityId: bookingId,
          details: {
            booking_no: current.booking_no,
            kind: 'sale',
            note: 'Sale order cancelled and piece is_sold_out reversed',
            piece_ids: soldPieceIds,
            cancel_reason: payload.cancel_reason ?? null,
          },
        })

        await syncOrCreateInvoice(client, bookingId, {
          createIfMissing: false,
          actor: req.user?.email || 'owner',
        })

        const full = await fetchFullBooking(client, bookingId)
        return formatBooking(full)
      }

      if (current.status !== 'reserved') {
        throw new AppError(
          409,
          `Only reserved bookings can be cancelled (current status: ${current.status}).`
        )
      }

      const soldItemsInMixedRes = await client.query(
        `SELECT bi.piece_id
         FROM booking_items bi
         JOIN pieces p ON p.id = bi.piece_id
         WHERE bi.booking_id = $1 AND bi.item_kind = 'sale' AND bi.status = 'sold'
         ORDER BY bi.piece_id ASC
         FOR UPDATE OF bi, p`,
        [bookingId]
      )
      const soldMixedPieceIds = soldItemsInMixedRes.rows.map((r) => r.piece_id)

      await client.query(
        `UPDATE bookings
         SET status = 'cancelled',
             cancelled_at = now(),
             cancel_reason = $2
         WHERE id = $1`,
        [bookingId, payload.cancel_reason ?? null]
      )
      await client.query(
        `UPDATE booking_items SET status = 'cancelled' WHERE booking_id = $1`,
        [bookingId]
      )
      if (soldMixedPieceIds.length > 0) {
        await client.query(
          `UPDATE pieces
           SET stock_quantity = stock_quantity + 1,
               is_sold_out = false
           WHERE id = ANY($1::uuid[])`,
          [soldMixedPieceIds]
        )
      }

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'cancel',
        entity: 'booking',
        entityId: bookingId,
        details: {
          booking_no: current.booking_no,
          kind: current.kind,
          restored_sale_piece_ids: soldMixedPieceIds,
          cancel_reason: payload.cancel_reason ?? null,
        },
      })

      await syncOrCreateInvoice(client, bookingId, {
        createIfMissing: false,
        actor: req.user?.email || 'owner',
      })

      const full = await fetchFullBooking(client, bookingId)
      return formatBooking(full)
    })

    return res.status(200).json({ data: cancelled })
  })
)

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const bookingId = assertUuid(req.params.id, 'booking id')
    const payload = updateBookingSchema.parse(req.body)

    let pieceIdsForConflict = []
    let effectiveRentDate = payload.rent_date || null
    let effectiveDueDate = payload.due_date || null

    let updated
    try {
      updated = await withTransaction(async (client) => {
        const currentRes = await client.query(
          `SELECT
             id, booking_no, kind, status, discount, deposit_amount, late_fee_charged,
             TO_CHAR(rent_date, 'YYYY-MM-DD') AS rent_date,
             TO_CHAR(due_date, 'YYYY-MM-DD') AS due_date,
             TO_CHAR((now() AT TIME ZONE 'Asia/Kolkata')::date, 'YYYY-MM-DD') AS today_str
           FROM bookings
           WHERE id = $1
           FOR UPDATE`,
          [bookingId]
        )
        if (currentRes.rows.length === 0) {
          throw new AppError(404, 'Booking not found')
        }

        const current = currentRes.rows[0]
        if (current.status !== 'reserved' && current.status !== 'active') {
          throw new AppError(
            409,
            `Only reserved or active bookings can be edited (current status: ${current.status}).`
          )
        }

        effectiveRentDate = payload.rent_date ?? current.rent_date
        effectiveDueDate = payload.due_date ?? current.due_date
        if (effectiveDueDate < effectiveRentDate) {
          throw new AppError(400, 'due_date cannot be before rent_date')
        }

        const existingItemsRes = await client.query(
          `SELECT bi.id, bi.piece_id, bi.item_kind, bi.rent_price, bi.status, bi.damage_charge
           FROM booking_items bi
           WHERE bi.booking_id = $1 AND bi.status <> 'cancelled'
           ORDER BY bi.created_at ASC
           FOR UPDATE OF bi`,
          [bookingId]
        )
        const existingByPiece = new Map(existingItemsRes.rows.map((r) => [r.piece_id, r]))

        let finalItemsPlan = null
        let newKind = current.kind

        if (payload.items) {
          const seen = new Set()
          finalItemsPlan = []
          for (const rawItem of payload.items) {
            if (seen.has(rawItem.piece_id)) {
              throw new AppError(400, `Duplicate piece_id in booking update: ${rawItem.piece_id}`)
            }
            seen.add(rawItem.piece_id)
            const prev = existingByPiece.get(rawItem.piece_id)
            const itemKind = rawItem.item_kind || rawItem.kind || prev?.item_kind || 'rent'
            finalItemsPlan.push({
              piece_id: rawItem.piece_id,
              itemKind,
              explicitPrice:
                rawItem.rent_price !== undefined
                  ? Number(rawItem.rent_price)
                  : rawItem.price !== undefined
                    ? Number(rawItem.price)
                    : undefined,
              prev,
            })
          }

          // Cannot drop or switch already-returned items on a partially returned booking
          for (const prev of existingItemsRes.rows) {
            if (prev.status === 'returned') {
              const kept = finalItemsPlan.find((p) => p.piece_id === prev.piece_id)
              if (!kept || kept.itemKind !== prev.item_kind) {
                throw new AppError(
                  409,
                  'Items already marked returned cannot be removed or changed.'
                )
              }
            }
          }

          const hasRentNext = finalItemsPlan.some((i) => i.itemKind === 'rent')
          const hasSaleNext = finalItemsPlan.some((i) => i.itemKind === 'sale')
          newKind = hasRentNext && hasSaleNext ? 'mixed' : hasRentNext ? 'rent' : 'sale'

          if (current.status === 'active' && newKind === 'sale') {
            throw new AppError(
              409,
              'Picked-up rental bills cannot be changed to sale-only. Record return first.'
            )
          }
        }

        const lockPieceIds = Array.from(
          new Set([
            ...existingItemsRes.rows.map((r) => r.piece_id),
            ...(finalItemsPlan ? finalItemsPlan.map((i) => i.piece_id) : []),
          ])
        ).sort()

        const piecesRes = lockPieceIds.length > 0
          ? await client.query(
              `SELECT id, name, rent_price, sale_price, sale_discount, default_deposit,
                      stock_quantity, operational_status, available_for_rent, available_for_sale,
                      listing_type, is_sold_out, archived_at
               FROM pieces
               WHERE id = ANY($1::uuid[])
               ORDER BY id ASC
               FOR UPDATE`,
              [lockPieceIds]
            )
          : { rows: [] }
        const pieceMap = new Map(piecesRes.rows.map((p) => [p.id, p]))

        let rentSubtotal = 0
        let damageTotal = 0

        if (finalItemsPlan) {
          for (const plan of finalItemsPlan) {
            const p = pieceMap.get(plan.piece_id)
            if (!p) {
              throw new AppError(404, `Garment piece not found: ${plan.piece_id}`)
            }
            if (!plan.prev) {
              if (p.archived_at !== null) {
                throw new AppError(409, `Piece "${p.name}" is archived and unavailable.`)
              }
              if (p.operational_status !== 'active') {
                throw new AppError(
                  409,
                  `Piece "${p.name}" is currently "${p.operational_status}" and cannot be added.`
                )
              }
            }

            if (plan.itemKind === 'sale') {
              const canSell =
                p.available_for_sale !== undefined
                  ? Boolean(p.available_for_sale)
                  : p.listing_type === 'sale' || p.listing_type === 'both'
              if (!plan.prev && !canSell) {
                throw new AppError(422, `Piece "${p.name}" is not listed for sale.`)
              }
              const defaultSale =
                Number(p.sale_price ?? 0) > 0
                  ? Math.max(0, Number(p.sale_price ?? 0) - Number(p.sale_discount ?? 0)) ||
                    Number(p.sale_price ?? 0)
                  : 0
              plan.resolvedPrice = Number(
                (plan.explicitPrice !== undefined
                  ? plan.explicitPrice
                  : plan.prev
                    ? Number(plan.prev.rent_price)
                    : defaultSale
                ).toFixed(2)
              )
              if (!plan.prev && !(plan.resolvedPrice > 0)) {
                throw new AppError(422, `Set the sale price for "${p.name}" first`)
              }
            } else {
              const canRent =
                p.available_for_rent !== undefined
                  ? Boolean(p.available_for_rent)
                  : p.listing_type === 'rent' || p.listing_type === 'both'
              if (!plan.prev && !canRent) {
                throw new AppError(422, `Piece "${p.name}" is not listed for rent.`)
              }
              plan.resolvedPrice = Number(
                (plan.explicitPrice !== undefined
                  ? plan.explicitPrice
                  : plan.prev
                    ? Number(plan.prev.rent_price)
                    : Number(p.rent_price ?? 0)
                ).toFixed(2)
              )
              if (!plan.prev && !(plan.resolvedPrice > 0)) {
                throw new AppError(422, `Set the rent price for "${p.name}" first`)
              }
            }
            rentSubtotal += plan.resolvedPrice
            damageTotal += Number(plan.prev?.damage_charge || 0)
          }

          // Adjust sale stock when sale items are added or removed
          const prevSoldSet = new Set(
            existingItemsRes.rows
              .filter((r) => r.item_kind === 'sale' && r.status === 'sold')
              .map((r) => r.piece_id)
          )
          const nextSoldSet = new Set(
            finalItemsPlan.filter((i) => i.itemKind === 'sale').map((i) => i.piece_id)
          )

          const removedSaleIds = [...prevSoldSet].filter((id) => !nextSoldSet.has(id))
          const addedSaleIds = [...nextSoldSet].filter((id) => !prevSoldSet.has(id))

          if (removedSaleIds.length > 0) {
            await client.query(
              `UPDATE pieces
               SET stock_quantity = stock_quantity + 1,
                   is_sold_out = false
               WHERE id = ANY($1::uuid[])`,
              [removedSaleIds]
            )
          }

          if (addedSaleIds.length > 0) {
            const openRentalRes = await client.query(
              `SELECT
                 bi.piece_id,
                 b.booking_no,
                 TO_CHAR(bi.rent_date, 'YYYY-MM-DD') AS rent_date,
                 TO_CHAR(bi.due_date, 'YYYY-MM-DD') AS due_date
               FROM booking_items bi
               JOIN bookings b ON b.id = bi.booking_id
               WHERE bi.piece_id = ANY($1::uuid[])
                 AND bi.booking_id <> $2
                 AND bi.status IN ('reserved', 'picked_up')
               ORDER BY bi.rent_date ASC`,
              [addedSaleIds, bookingId]
            )
            const openByPiece = new Map()
            for (const r of openRentalRes.rows) {
              if (!openByPiece.has(r.piece_id)) openByPiece.set(r.piece_id, [])
              openByPiece.get(r.piece_id).push(r)
            }
            for (const sid of addedSaleIds) {
              const p = pieceMap.get(sid)
              if (p.is_sold_out || Number(p.stock_quantity || 0) <= 0) {
                throw new AppError(409, `Piece "${p.name}" is already sold out.`)
              }
              const openRentals = openByPiece.get(sid) || []
              if (Number(p.stock_quantity || 0) - openRentals.length < 1) {
                const c = openRentals[0]
                throw new AppError(
                  409,
                  `Piece "${p.name}" has open booking ${c.booking_no} (${c.rent_date} to ${c.due_date}) and cannot be sold.`
                )
              }
            }

            await client.query(
              `UPDATE pieces
               SET stock_quantity = stock_quantity - 1,
                   is_sold_out = CASE WHEN stock_quantity - 1 <= 0 THEN true ELSE false END
               WHERE id = ANY($1::uuid[])`,
              [addedSaleIds]
            )
          }
        } else {
          for (const row of existingItemsRes.rows) {
            rentSubtotal += Number(row.rent_price || 0)
            damageTotal += Number(row.damage_charge || 0)
          }
        }

        const rentRowsForCap = (
          finalItemsPlan
            ? finalItemsPlan.filter((i) => i.itemKind === 'rent').map((i) => pieceMap.get(i.piece_id))
            : existingItemsRes.rows
                .filter((r) => r.item_kind === 'rent' && (r.status === 'reserved' || r.status === 'picked_up'))
                .map((r) => pieceMap.get(r.piece_id))
        ).filter(Boolean)

        pieceIdsForConflict = rentRowsForCap.map((p) => p.id)

        if (
          rentRowsForCap.length > 0 &&
          (payload.rent_date !== undefined || payload.due_date !== undefined || payload.items !== undefined)
        ) {
          await assertRentalCapacity(
            client,
            rentRowsForCap,
            effectiveRentDate,
            effectiveDueDate,
            bookingId
          )
        }

        // Verify totals and financials against existing payments
        const nextDiscount = Number(
          Number(payload.discount !== undefined ? payload.discount : current.discount || 0).toFixed(2)
        )
        if (nextDiscount > rentSubtotal + 0.001) {
          throw new AppError(422, 'Discount cannot exceed item subtotal.')
        }

        const nextDeposit =
          newKind === 'sale'
            ? 0
            : Number(
                Number(
                  payload.deposit_amount !== undefined
                    ? payload.deposit_amount
                    : current.deposit_amount || 0
                ).toFixed(2)
              )

        const finRes = await client.query(
          `SELECT paid_in_charges, deposit_held FROM booking_financials WHERE booking_id = $1`,
          [bookingId]
        )
        const paidInCharges = Number(finRes.rows[0]?.paid_in_charges ?? 0)
        const depositHeld = Number(finRes.rows[0]?.deposit_held ?? 0)
        const nextChargesTotal = Number(
          Math.max(0, rentSubtotal - nextDiscount + Number(current.late_fee_charged || 0) + damageTotal).toFixed(2)
        )
        if (nextChargesTotal + 0.001 < paidInCharges) {
          throw new AppError(
            422,
            `Bill total (₹${nextChargesTotal.toLocaleString('en-IN')}) cannot be reduced below amount already paid (₹${paidInCharges.toLocaleString('en-IN')}).`
          )
        }
        if (nextDeposit + 0.001 < depositHeld) {
          throw new AppError(
            422,
            `Security deposit (₹${nextDeposit.toLocaleString('en-IN')}) cannot be less than deposit already held (₹${depositHeld.toLocaleString('en-IN')}).`
          )
        }

        // Apply booking_items updates if requested, or sync dates onto open rental items
        if (finalItemsPlan) {
          const keptIds = new Set(finalItemsPlan.map((i) => i.piece_id))
          const removedIds = existingItemsRes.rows
            .filter((r) => !keptIds.has(r.piece_id))
            .map((r) => r.piece_id)
          if (removedIds.length > 0) {
            await client.query(
              `DELETE FROM booking_items WHERE booking_id = $1 AND piece_id = ANY($2::uuid[])`,
              [bookingId, removedIds]
            )
          }
          for (const plan of finalItemsPlan) {
            const isSale = plan.itemKind === 'sale'
            const nextItemStatus = isSale
              ? 'sold'
              : plan.prev && (plan.prev.status === 'returned' || plan.prev.status === 'picked_up')
                ? plan.prev.status
                : current.status === 'active'
                  ? 'picked_up'
                  : 'reserved'
            const itemRentDate = isSale ? current.today_str : effectiveRentDate
            const itemDueDate = isSale ? current.today_str : effectiveDueDate

            if (plan.prev) {
              await client.query(
                `UPDATE booking_items
                 SET item_kind = $2,
                     rent_price = $3,
                     status = $4,
                     rent_date = $5,
                     due_date = $6
                 WHERE id = $1`,
                [plan.prev.id, plan.itemKind, plan.resolvedPrice, nextItemStatus, itemRentDate, itemDueDate]
              )
            } else {
              await client.query(
                `INSERT INTO booking_items (
                   booking_id, piece_id, item_kind, rent_price, status, rent_date, due_date
                 )
                 VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [bookingId, plan.piece_id, plan.itemKind, plan.resolvedPrice, nextItemStatus, itemRentDate, itemDueDate]
              )
            }
          }
        } else if (payload.rent_date !== undefined || payload.due_date !== undefined) {
          await client.query(
            `UPDATE booking_items
             SET rent_date = $2,
                 due_date = $3
             WHERE booking_id = $1 AND item_kind = 'rent' AND status IN ('reserved', 'picked_up')`,
            [bookingId, effectiveRentDate, effectiveDueDate]
          )
        }

        const nextStatus =
          finalItemsPlan && newKind === 'sale' && current.status === 'reserved'
            ? 'completed'
            : current.status

        const setClauses = ['kind = $1', 'status = $2', 'rent_date = $3', 'due_date = $4', 'discount = $5', 'deposit_amount = $6']
        const params = [newKind, nextStatus, effectiveRentDate, effectiveDueDate, nextDiscount, nextDeposit]
        if (payload.event_date !== undefined) {
          params.push(payload.event_date)
          setClauses.push(`event_date = $${params.length}`)
        }
        if (payload.notes !== undefined) {
          params.push(payload.notes)
          setClauses.push(`notes = $${params.length}`)
        }
        if (nextStatus === 'completed') {
          setClauses.push('picked_up_at = NULL', 'returned_at = NULL')
        }
        params.push(bookingId)

        await client.query(
          `UPDATE bookings SET ${setClauses.join(', ')} WHERE id = $${params.length}`,
          params
        )

        await writeAuditLog(client, {
          actor: req.user?.email || 'owner',
          action: 'edit',
          entity: 'booking',
          entityId: bookingId,
          details: {
            booking_no: current.booking_no,
            ...payload,
          },
        })

        await syncOrCreateInvoice(client, bookingId, {
          createIfMissing: false,
          actor: req.user?.email || 'owner',
        })

        const full = await fetchFullBooking(client, bookingId)
        return formatBooking(full)
      })
    } catch (err) {
      await throwConflictFromExclusionError(
        err,
        pieceIdsForConflict,
        effectiveRentDate,
        effectiveDueDate,
        bookingId
      )
    }

    return res.status(200).json({ data: updated })
  })
)

export default router
