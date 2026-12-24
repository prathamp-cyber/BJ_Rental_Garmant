/**
 * Pure invoice line-item and total calculations (kept dependency-free so BookingsDetailPage
 * does not eagerly pull jsPDF/html2canvas into the initial bundle).
 */
export function computeInvoiceTotals(booking, invoice = null) {
  const effectiveKind = invoice?.kind || booking?.kind || 'rent'
  const isRental = effectiveKind === 'rent' || effectiveKind === 'mixed'
  const isMixed = effectiveKind === 'mixed'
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
        sku: line.sku || piece.sku || null,
        category: line.category || piece.category || '-',
        size: line.size || piece.size || '-',
        itemKind: line.item_kind || (effectiveKind === 'sale' ? 'sale' : 'rent'),
        quantity: Number(line.quantity || 1),
        amount: Number(line.amount || 0),
      }))
  } else if (Array.isArray(booking?.items) && booking.items.length > 0) {
    lineItems = booking.items.map((item) => ({
      name: item.piece?.name || item.piece_name || piece.name || 'Garment',
      sku: item.piece?.sku || item.piece_sku || piece.sku || null,
      category: item.piece?.category || item.category || piece.category || '-',
      size: item.piece?.size || item.size || piece.size || '-',
      itemKind:
        item.item_kind ||
        (effectiveKind === 'sale' || item.status === 'sold' ? 'sale' : 'rent'),
      quantity: Number(item.quantity || 1),
      amount: Number(item.rent_price || 0),
    }))
  } else {
    lineItems = [
      {
        name: piece.name || 'Garment',
        sku: piece.sku || null,
        category: piece.category || '-',
        size: piece.size || '-',
        itemKind: effectiveKind === 'sale' ? 'sale' : 'rent',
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

  const netCharges = Number(
    Math.max(0, subtotal - cleanDiscount + lateFee + damageCharge).toFixed(2)
  )

  const totalAmount =
    invoice?.total_amount !== undefined && invoice?.total_amount !== null
      ? Number(Number(invoice.total_amount).toFixed(2))
      : netCharges

  return {
    isRental,
    isMixed,
    lineItems,
    subtotal,
    discount: cleanDiscount,
    lateFee,
    damageCharge,
    depositAmount,
    netCharges,
    totalAmount,
  }
}

export function computeSaleInvoiceTotals(booking, invoice = null) {
  return computeInvoiceTotals(booking, invoice)
}
