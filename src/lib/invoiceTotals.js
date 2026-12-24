/**
 * Pure invoice line-item and total calculations (kept dependency-free so BookingsDetailPage
 * does not eagerly pull jsPDF/html2canvas into the initial bundle).
 */
export function computeInvoiceTotals(booking, invoice = null) {
  const isRental = (invoice?.kind || booking?.kind) === 'rent'
  const piece = booking?.piece || {}
  let lineItems = []

  if (Array.isArray(invoice?.lines) && invoice.lines.length > 0) {
    lineItems = invoice.lines
      .filter(
        (line) =>
          line?.type !== 'deposit' &&
          line?.type !== 'late_fee' &&
          line?.type !== 'damage' &&
          !['Deposit', 'Late Fee', 'Damage'].includes(line?.category)
      )
      .map((line) => ({
        name: line.description || piece.name || 'Garment',
        category: line.category || piece.category || '-',
        size: line.size || piece.size || '-',
        quantity: Number(line.quantity || 1),
        amount: Number(line.amount || 0),
      }))
  } else if (Array.isArray(booking?.items) && booking.items.length > 0) {
    lineItems = booking.items.map((item) => ({
      name: item.piece?.name || item.piece_name || piece.name || 'Garment',
      category: item.piece?.category || item.category || piece.category || '-',
      size: item.piece?.size || item.size || piece.size || '-',
      quantity: Number(item.quantity || 1),
      amount: Number(item.rent_price || 0),
    }))
  } else {
    lineItems = [
      {
        name: piece.name || 'Garment',
        category: piece.category || '-',
        size: piece.size || '-',
        quantity: 1,
        amount: Number(piece.rent_price || piece.sale_price || 0),
      },
    ]
  }

  const subtotal = Number(
    (
      invoice?.subtotal ??
      lineItems.reduce((sum, item) => sum + Number(item.amount || 0), 0)
    ).toFixed(2)
  )
  const cleanDiscount = Number(
    Math.max(0, Number(invoice?.discount ?? booking?.discount ?? 0)).toFixed(2)
  )
  const lateFee = isRental
    ? Number(Math.max(0, Number(invoice?.late_fee ?? booking?.late_fee_charged ?? 0)).toFixed(2))
    : 0
  const damageCharge = isRental
    ? Number(
        Math.max(
          0,
          Number(invoice?.damage_charge ?? booking?.financials?.damage_total ?? 0)
        ).toFixed(2)
      )
    : 0
  const depositAmount = isRental
    ? Number(Math.max(0, Number(invoice?.deposit_amount ?? booking?.deposit_amount ?? 0)).toFixed(2))
    : 0

  const totalAmount =
    invoice?.total_amount !== undefined && invoice?.total_amount !== null
      ? Number(Number(invoice.total_amount).toFixed(2))
      : Number(
          Math.max(0, subtotal - cleanDiscount + lateFee + damageCharge + depositAmount).toFixed(2)
        )

  return {
    isRental,
    lineItems,
    subtotal,
    discount: cleanDiscount,
    lateFee,
    damageCharge,
    depositAmount,
    totalAmount,
  }
}

export function computeSaleInvoiceTotals(booking, invoice = null) {
  return computeInvoiceTotals(booking, invoice)
}
