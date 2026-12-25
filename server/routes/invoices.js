import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { syncOrCreateInvoice } from '../utils/invoiceSync.js'
import { assertUuid, formatInvoice } from '../utils/serializers.js'

const router = Router()

const createInvoiceSchema = z.object({
  booking_id: z.string().uuid('Valid booking_id is required'),
})

async function handleGetByBookingId(req, res) {
  const bookingId = assertUuid(req.params.bookingId, 'booking id')
  const result = await query(
    `SELECT
       i.id, i.booking_id, b.kind, i.invoice_number, i.subtotal, i.discount, i.late_fee,
       i.damage_charge, i.deposit_amount, i.total_amount, i.lines, i.generated_at,
       i.created_at, i.updated_at
     FROM invoices i
     JOIN bookings b ON b.id = i.booking_id
     WHERE i.booking_id = $1`,
    [bookingId]
  )

  if (result.rows.length === 0) {
    throw new AppError(404, 'Invoice not found')
  }

  return res.status(200).json({ data: formatInvoice(result.rows[0]) })
}

router.get('/by-booking/:bookingId', asyncHandler(handleGetByBookingId))
router.get('/:bookingId', asyncHandler(handleGetByBookingId))

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const { booking_id } = createInvoiceSchema.parse(req.body)

    const { invoice, created } = await withTransaction((client) =>
      syncOrCreateInvoice(client, booking_id, {
        createIfMissing: true,
        actor: req.user?.email || 'owner',
      })
    )

    return res.status(created ? 201 : 200).json({ data: invoice })
  })
)

export default router
