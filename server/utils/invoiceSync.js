import { AppError } from '../middleware/errorHandler.js'
import { writeAuditLog } from './audit.js'
import { formatInvoice } from './serializers.js'

const INVOICE_COLUMNS_SQL = `
  id, booking_id, invoice_number, subtotal, discount, late_fee,
  damage_charge, deposit_amount, total_amount, lines, generated_at,
  created_at, updated_at
`

async function computeInvoiceSnapshot(client, booking) {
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
    [booking.id]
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
    const lineKind =
      item.item_kind || (booking.kind === 'sale' || item.status === 'sold' ? 'sale' : 'rent')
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

  return {
    subtotal,
    discount,
    lateFee,
    damageCharge,
    depositAmount,
    totalAmount,
    lines,
  }
}

/**
 * Keeps an already-generated invoice synchronized after booking edits, returns, or cancellations,
 * or creates a new invoice when `createIfMissing` is true. Must be called inside a transaction.
 */
export async function syncOrCreateInvoice(
  client,
  bookingId,
  { createIfMissing = false, actor = 'owner' } = {}
) {
  // Always lock the parent booking row before querying/updating invoices to preserve a consistent lock order
  const bookingRes = await client.query(
    `SELECT b.id, b.booking_no, b.kind, b.discount, b.late_fee_charged, b.deposit_amount
     FROM bookings b
     WHERE b.id = $1
     FOR UPDATE`,
    [bookingId]
  )
  if (bookingRes.rows.length === 0) {
    if (createIfMissing) {
      throw new AppError(404, 'Booking not found')
    }
    return { invoice: null, created: false, updated: false }
  }

  const existingRes = await client.query(
    `SELECT ${INVOICE_COLUMNS_SQL} FROM invoices WHERE booking_id = $1 FOR UPDATE`,
    [bookingId]
  )
  if (existingRes.rows.length === 0 && !createIfMissing) {
    return { invoice: null, created: false, updated: false }
  }

  const booking = bookingRes.rows[0]
  const snap = await computeInvoiceSnapshot(client, booking)

  if (existingRes.rows.length > 0) {
    const existing = existingRes.rows[0]
    const updateRes = await client.query(
      `UPDATE invoices
       SET subtotal = $2,
           discount = $3,
           late_fee = $4,
           damage_charge = $5,
           deposit_amount = $6,
           total_amount = $7,
           lines = $8::jsonb
       WHERE id = $1
       RETURNING ${INVOICE_COLUMNS_SQL}`,
      [
        existing.id,
        snap.subtotal,
        snap.discount,
        snap.lateFee,
        snap.damageCharge,
        snap.depositAmount,
        snap.totalAmount,
        JSON.stringify(snap.lines),
      ]
    )
    return {
      invoice: formatInvoice({ ...updateRes.rows[0], kind: booking.kind }),
      created: false,
      updated: true,
    }
  }

  const seqRes = await client.query(`SELECT nextval('invoice_number_seq') AS seq`)
  const seqNum = Number(seqRes.rows[0].seq)
  const invoiceNumber = `INV-${String(seqNum).padStart(4, '0')}`

  const insertRes = await client.query(
    `INSERT INTO invoices (
       booking_id, invoice_number, subtotal, discount, late_fee,
       damage_charge, deposit_amount, total_amount, lines, generated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, now())
     RETURNING ${INVOICE_COLUMNS_SQL}`,
    [
      bookingId,
      invoiceNumber,
      snap.subtotal,
      snap.discount,
      snap.lateFee,
      snap.damageCharge,
      snap.depositAmount,
      snap.totalAmount,
      JSON.stringify(snap.lines),
    ]
  )

  const createdInvoice = formatInvoice({ ...insertRes.rows[0], kind: booking.kind })

  await writeAuditLog(client, {
    actor,
    action: 'create',
    entity: 'invoice',
    entityId: createdInvoice.id,
    details: {
      booking_id: bookingId,
      invoice_number: createdInvoice.invoice_number,
      total_amount: createdInvoice.total_amount,
    },
  })

  return { invoice: createdInvoice, created: true, updated: false }
}
