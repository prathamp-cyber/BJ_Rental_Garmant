import { SHOP_CONFIG, formatPhoneDisplay } from '../config/shop'

export function extractIndianPhoneDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12)
  }
  if (digits.length > 10 && digits.startsWith('0')) {
    return digits.slice(1, 11)
  }
  return digits.slice(0, 10)
}

export function formatBillInr(value) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export function formatBillDate(raw) {
  if (!raw) return '-'
  const str = String(raw).trim()
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(str) ? new Date(`${str}T00:00:00`) : new Date(str)
  if (Number.isNaN(dt.getTime())) return str
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function createClientIdempotencyKey(prefix = 'op') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`
}

export function buildBookingWhatsAppUrl(booking, siteInfo) {
  const digits = extractIndianPhoneDigits(booking?.customer_phone)
  if (!digits) return null
  const waTarget = digits.length === 10 ? `91${digits}` : digits

  const isMixed = booking.kind === 'mixed'
  const isRental = booking.kind === 'rent' || isMixed
  const items = Array.isArray(booking.items) ? booking.items : []
  const financials = booking.financials || {}

  const shopName = siteInfo?.shop_name || SHOP_CONFIG.name
  const tagline = siteInfo?.tagline || SHOP_CONFIG.tagline
  const subtotal = items.reduce((s, it) => s + Number(it.rent_price || 0), 0)
  const discount = Number(booking.discount || 0)
  const lateFee = Number(booking.late_fee_charged ?? financials.late_fee ?? 0)
  const damageTotal = Number(financials.damage_total ?? 0)
  const netCharges = Number(
    financials.charges_total ?? Math.max(0, subtotal - discount + lateFee + damageTotal)
  )
  const paidCharges = Number(financials.paid_in_charges ?? 0)
  const balanceDue = Number(financials.balance_due ?? Math.max(0, netCharges - paidCharges))
  const depositExpected = Number(booking.deposit_amount ?? financials.deposit_expected ?? 0)
  const depositHeld = Number(financials.deposit_held ?? 0)

  const itemLines = items.map((it, idx) => {
    const tag = it.item_kind === 'sale' ? 'BUY' : 'RENT'
    const name = it.piece?.name || it.piece_name || 'Garment'
    const sku = it.piece?.sku ? ` (${it.piece.sku})` : ''
    const statusNote = it.item_kind === 'rent' && it.status === 'returned' ? ' [Returned]' : ''
    return `${idx + 1}. [${tag}] ${name}${sku} - ${formatBillInr(it.rent_price)}${statusNote}`
  })

  const billLabel = isMixed
    ? 'Sale & Rental Bill'
    : isRental
      ? 'Rental Booking Bill'
      : 'Purchase Bill'

  const lines = [
    `*${shopName}* (${tagline})`,
    `${billLabel} *${booking.booking_no}*`,
    `Customer: ${booking.customer_name} (${digits})`,
    '',
    '*Items:*',
    ...itemLines,
  ]

  if (isRental && booking.rent_date && booking.due_date) {
    lines.push(
      '',
      `Pickup: ${formatBillDate(booking.rent_date)} | Return: ${formatBillDate(booking.due_date)}`
    )
  }

  lines.push('', `Bill Subtotal: ${formatBillInr(subtotal)}`)
  if (discount > 0) lines.push(`Discount: - ${formatBillInr(discount)}`)
  if (lateFee > 0) lines.push(`Late Fee: ${formatBillInr(lateFee)}`)
  if (damageTotal > 0) lines.push(`Damage Charge: ${formatBillInr(damageTotal)}`)
  lines.push(`*Bill Total (Charges): ${formatBillInr(netCharges)}*`)
  lines.push(`Paid: ${formatBillInr(paidCharges)}`)
  if (balanceDue > 0) lines.push(`*Balance Due: ${formatBillInr(balanceDue)}*`)

  if (isRental && (depositExpected > 0 || depositHeld > 0)) {
    const statusText =
      booking.status === 'returned'
        ? depositHeld > 0
          ? `Held ${formatBillInr(depositHeld)}`
          : 'Settled / Refunded'
        : depositHeld >= depositExpected
          ? `Collected ${formatBillInr(depositHeld)}`
          : depositHeld > 0
            ? `Collected ${formatBillInr(depositHeld)}, Due ${formatBillInr(depositExpected - depositHeld)}`
            : 'Due at pickup'
    lines.push(
      '',
      `*Security Deposit (Refundable · Separate):* ${formatBillInr(depositExpected)} (${statusText})`
    )
  }

  const contactPhone = formatPhoneDisplay(siteInfo?.phone || SHOP_CONFIG.phone)
  if (contactPhone) {
    lines.push('', `Showroom Contact: ${contactPhone}`)
  }

  return `https://wa.me/${waTarget}?text=${encodeURIComponent(lines.join('\n'))}`
}
