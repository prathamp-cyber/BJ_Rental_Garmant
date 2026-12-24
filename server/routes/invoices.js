import { Router } from 'express'
import { z } from 'zod'
import { query, withTransaction } from '../db.js'
import { AppError, asyncHandler } from '../middleware/errorHandler.js'
import { writeAuditLog } from '../utils/audit.js'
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

    const { invoice, created } = await withTransaction(async (client) => {
      // Lock booking row to serialize concurrent invoice creation for the same booking
      const bookingRes = await client.query(
        `SELECT b.id, b.booking_no, b.kind, b.discount, b.late_fee_charged, b.deposit_amount
         FROM bookings b
         WHERE b.id = $1
         FOR UPDATE`,
        [booking_id]
      )

      if (bookingRes.rows.length === 0) {
        throw new AppError(404, 'Booking not found')
      }

      const booking = bookingRes.rows[0]

      const existingRes = await client.query(
        `SELECT
           id, booking_id, invoice_number, subtotal, discount, late_fee,
           damage_charge, deposit_amount, total_amount, lines, generated_at,
           created_at, updated_at
         FROM invoices
         WHERE booking_id = $1`,
        [booking_id]
      )

      if (existingRes.rows.length > 0) {
        return { invoice: formatInvoice({ ...existingRes.rows[0], kind: booking.kind }), created: false }
      }

      const itemsRes = await client.query(
        `SELECT
           bi.item_kind,
           bi.rent_price,
           bi.damage_charge,
           bi.damage_note,
           bi.status,
           p.name AS piece_name,
           c.name AS category_name,
           p.size AS piece_size,
           p.sku AS piece_sku
         FROM booking_items bi
         JOIN pieces p ON p.id = bi.piece_id
         JOIN categories c ON c.id = p.category_id
         WHERE bi.booking_id = $1 AND bi.status <> 'cancelled'
         ORDER BY bi.created_at ASC`,
        [booking_id]
      )

      const hasRentals =
        booking.kind === 'rent' ||
        booking.kind === 'mixed' ||
        itemsRes.rows.some((it) => it.item_kind === 'rent')
      let subtotal = 0
      let rawDamageCharge = 0
      const lines = []

      for (const item of itemsRes.rows) {
        // For a sale, booking_items.rent_price holds the sale price at that moment
        const itemAmount = Number(item.rent_price || 0)
        subtotal += itemAmount
        const lineKind = item.item_kind || (booking.kind === 'sale' || item.status === 'sold' ? 'sale' : 'rent')
        if (lineKind === 'rent') {
          rawDamageCharge += Number(item.damage_charge || 0)
        }
        lines.push({
          description: item.piece_name,
          sku: item.piece_sku,
          category: item.category_name,
          size: item.piece_size,
          item_kind: lineKind,
          amount: Number(itemAmount.toFixed(2)),
        })
      }

      const discount = Number(booking.discount || 0)
      const lateFee = hasRentals ? Number(Number(booking.late_fee_charged || 0).toFixed(2)) : 0
      const damageCharge = hasRentals ? Number(rawDamageCharge.toFixed(2)) : 0
      const depositAmount = hasRentals ? Number(Number(booking.deposit_amount || 0).toFixed(2)) : 0

      if (hasRentals && depositAmount > 0) {
        lines.push({
          type: 'deposit',
          description: 'Refundable security deposit',
          refundable: true,
          amount: depositAmount,
        })
      }

      subtotal = Number(subtotal.toFixed(2))
      const totalAmount = Number(
        Math.max(0, subtotal - discount + lateFee + damageCharge).toFixed(2)
      )

      const seqRes = await client.query(`SELECT nextval('invoice_number_seq') AS seq`)
      const seqNum = Number(seqRes.rows[0].seq)
      const invoiceNumber = `INV-${String(seqNum).padStart(4, '0')}`

      const insertRes = await client.query(
        `INSERT INTO invoices (
           booking_id, invoice_number, subtotal, discount, late_fee,
           damage_charge, deposit_amount, total_amount, lines, generated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, now())
         RETURNING
           id, booking_id, invoice_number, subtotal, discount, late_fee,
           damage_charge, deposit_amount, total_amount, lines, generated_at,
           created_at, updated_at`,
        [
          booking_id,
          invoiceNumber,
          subtotal,
          discount,
          lateFee,
          damageCharge,
          depositAmount,
          totalAmount,
          JSON.stringify(lines),
        ]
      )

      const createdInvoice = formatInvoice({ ...insertRes.rows[0], kind: booking.kind })

      await writeAuditLog(client, {
        actor: req.user?.email || 'owner',
        action: 'create',
        entity: 'invoice',
        entityId: createdInvoice.id,
        details: {
          booking_id,
          invoice_number: createdInvoice.invoice_number,
          total_amount: createdInvoice.total_amount,
        },
      })

      return { invoice: createdInvoice, created: true }
    })

    return res.status(created ? 201 : 200).json({ data: invoice })
  })
)

export default router
