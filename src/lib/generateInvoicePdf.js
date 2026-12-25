import { jsPDF as NamedJsPDF } from 'jspdf'
import { SHOP_CONFIG } from '../config/shop.js'
import { computeInvoiceTotals, computeSaleInvoiceTotals } from './invoiceTotals.js'

export { computeInvoiceTotals, computeSaleInvoiceTotals }

let cachedLogoDataUrl = undefined

async function loadInvoiceLogoDataUrl() {
  const configuredPdfLogo = SHOP_CONFIG.logos?.pdf || '/brand/logo-circle.png'
  if (!configuredPdfLogo) {
    return null
  }
  if (cachedLogoDataUrl !== undefined) {
    return cachedLogoDataUrl
  }
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return null
  }
  try {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), 1500)
    const res = await fetch(configuredPdfLogo, { signal: controller.signal })
    window.clearTimeout(timer)
    if (!res.ok) {
      return null
    }
    const blob = await res.blob()
    const dataUrl = await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
    if (dataUrl) {
      cachedLogoDataUrl = dataUrl
    }
    return dataUrl
  } catch {
    return null
  }
}

function formatInr(amount) {
  return `Rs. ${Number(amount || 0).toLocaleString('en-IN')}`
}

function formatInvoiceDate(raw) {
  if (!raw) return '-'
  const str = String(raw).trim()
  const d = /^\d{4}-\d{2}-\d{2}$/.test(str) ? new Date(`${str}T00:00:00`) : new Date(str)
  if (Number.isNaN(d.getTime())) return str
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// Calculations imported from ./invoiceTotals.js

export function buildInvoicePdfDoc(
  booking,
  invoiceOrNumber,
  shopOverrides = null,
  logoDataUrl = null
) {
  // Strict A4 portrait (210mm x 297mm)
  const doc = new NamedJsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const invoiceObj =
    invoiceOrNumber && typeof invoiceOrNumber === 'object' ? invoiceOrNumber : null
  const invoiceNumber = invoiceObj?.invoice_number || String(invoiceOrNumber || '')

  const {
    isRental,
    isMixed,
    lineItems,
    subtotal,
    discount,
    lateFee,
    damageCharge,
    depositAmount,
    netCharges,
    totalAmount,
  } = computeInvoiceTotals(booking, invoiceObj)

  const shopName = shopOverrides?.shop_name || SHOP_CONFIG.name
  const tagline = shopOverrides?.tagline ?? SHOP_CONFIG.tagline
  const city = shopOverrides?.city ?? SHOP_CONFIG.city
  const instagram = shopOverrides?.instagram ?? SHOP_CONFIG.instagram
  const phone = shopOverrides?.phone ?? SHOP_CONFIG.phone
  const address = shopOverrides?.address ?? SHOP_CONFIG.address
  const gstin = SHOP_CONFIG.gstin

  // Official BJ Rental Cream, Brown & White palette
  const inkColor = [43, 29, 20]        // #2B1D14 ink
  const mutedColor = [107, 74, 47]     // #6B4A2F mid brown
  const maroonColor = [74, 46, 31]     // #4A2E1F brown primary
  const goldColor = [160, 124, 84]     // #A07C54 tan accent
  const tintBg = [250, 244, 234]       // #FAF4EA cream
  const zebraBg = [253, 249, 243]      // Soft cream alternating row fill
  const borderColor = [230, 211, 179]  // #E6D3B3 beige border

  const LEFT = 16
  const RIGHT = 194
  const CONTENT_W = RIGHT - LEFT // 178mm
  const PAGE_BOTTOM_SAFE = 264 // Reserve space for bottom footer

  // -------------------------------------------------------------------------
  // 1. HEADER (Left: Circle Logo + Business Identity <= 106mm; Right: Invoice Meta)
  // -------------------------------------------------------------------------
  let headerTextX = LEFT
  const logoSize = 16
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', LEFT, 13.5, logoSize, logoSize)
      headerTextX = LEFT + logoSize + 4
    } catch {
      headerTextX = LEFT
    }
  }

  const leftColRightEdge = 122
  const leftMaxWidth = leftColRightEdge - headerTextX

  doc.setFont('times', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...maroonColor)
  const nameLines = doc.splitTextToSize(String(shopName), leftMaxWidth)
  doc.text(nameLines, headerTextX, 19.5)
  let leftY = 19.5 + nameLines.length * 6

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.2)
  doc.setTextColor(...mutedColor)

  const writeLeftWrapped = (text, lineH = 3.9) => {
    if (!text) return
    const lines = doc.splitTextToSize(String(text), leftMaxWidth)
    doc.text(lines, headerTextX, leftY)
    leftY += lines.length * lineH
  }

  writeLeftWrapped(tagline)
  const cityInsta = [city, instagram ? `Instagram: ${instagram}` : ''].filter(Boolean).join('  |  ')
  writeLeftWrapped(cityInsta)
  if (phone) writeLeftWrapped(`Phone: ${phone}`)
  if (address) writeLeftWrapped(address)
  if (gstin) writeLeftWrapped(`GSTIN: ${gstin}`)

  // Right-aligned Invoice Meta (x = 128..194)
  let rightY = 19
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(...maroonColor)
  doc.text(
    isMixed ? 'SALE & RENTAL INVOICE' : isRental ? 'RENTAL INVOICE' : 'SALE INVOICE',
    RIGHT,
    rightY,
    { align: 'right' }
  )
  rightY += 6

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(...inkColor)
  doc.text(`Invoice #: ${invoiceNumber}`, RIGHT, rightY, { align: 'right' })
  rightY += 5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...mutedColor)
  const rawDate = invoiceObj?.generated_at || booking?.rent_date || booking?.created_at || new Date().toISOString()
  doc.text(`Date: ${formatInvoiceDate(rawDate)}`, RIGHT, rightY, { align: 'right' })
  rightY += 4.5

  if (booking?.booking_no) {
    doc.text(`Booking Ref: ${booking.booking_no}`, RIGHT, rightY, { align: 'right' })
    rightY += 4.5
  }

  const dividerY = Math.max(leftY, rightY, logoDataUrl ? 30 : 30) + 2.5

  // Burgundy & Gold double divider
  doc.setDrawColor(...maroonColor)
  doc.setLineWidth(0.75)
  doc.line(LEFT, dividerY, RIGHT, dividerY)
  doc.setDrawColor(...goldColor)
  doc.setLineWidth(0.35)
  doc.line(LEFT, dividerY + 1.3, RIGHT, dividerY + 1.3)

  // -------------------------------------------------------------------------
  // 2. CUSTOMER & TRANSACTION DETAILS (Aligned Two-Column Layout)
  // -------------------------------------------------------------------------
  let y = dividerY + 8.5

  // Left Column (x = 16..112, maxWidth = 94mm): Billed To
  const custMaxW = 94
  let custY = y
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(...maroonColor)
  doc.text('BILLED TO', LEFT, custY)
  custY += 5

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...inkColor)
  const custNameLines = doc.splitTextToSize(String(booking?.customer_name || 'Customer'), custMaxW)
  doc.text(custNameLines, LEFT, custY)
  custY += custNameLines.length * 4.6

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...mutedColor)
  doc.text(`Phone: ${booking?.customer_phone || 'N/A'}`, LEFT, custY)
  custY += 4.4

  if (booking?.customer_address) {
    const addrLines = doc.splitTextToSize(`Address: ${booking.customer_address}`, custMaxW)
    doc.text(addrLines, LEFT, custY)
    custY += addrLines.length * 4.2
  }

  // Right Column (x = 118..194, right-aligned): Rental or Sale Details
  let metaY = y
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(...maroonColor)
  doc.text(isRental ? 'RENTAL DETAILS' : 'SALE DETAILS', RIGHT, metaY, { align: 'right' })
  metaY += 5

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  if (isRental) {
    doc.setTextColor(...inkColor)
    doc.text(
      `Rental Period: ${formatInvoiceDate(booking?.rent_date)} to ${formatInvoiceDate(booking?.due_date)}`,
      RIGHT,
      metaY,
      { align: 'right' }
    )
    metaY += 4.6
    if (booking?.due_date) {
      doc.setTextColor(...mutedColor)
      doc.text(`Return Due: ${formatInvoiceDate(booking.due_date)}`, RIGHT, metaY, { align: 'right' })
      metaY += 4.4
    }
  } else {
    doc.setTextColor(...inkColor)
    doc.text(
      `Sale Date: ${formatInvoiceDate(booking?.rent_date || booking?.created_at || rawDate)}`,
      RIGHT,
      metaY,
      { align: 'right' }
    )
    metaY += 4.6
  }

  y = Math.max(custY, metaY) + 6

  // -------------------------------------------------------------------------
  // 3. ITEMS TABLE (Item, Category, Size, Qty, Amount)
  // -------------------------------------------------------------------------
  // Column geometry inside 16..194 (178mm total)
  const COL_ITEM_X = 19
  const COL_ITEM_W = 69
  const COL_CAT_X = 91
  const COL_CAT_W = 34
  const COL_SIZE_X = 128
  const COL_SIZE_W = 19
  const COL_QTY_X = 156
  const COL_AMT_X = 191

  const drawItemsTableHeader = (headerY) => {
    doc.setFillColor(...tintBg)
    doc.rect(LEFT, headerY, CONTENT_W, 8.5, 'F')
    doc.setDrawColor(...borderColor)
    doc.setLineWidth(0.35)
    doc.rect(LEFT, headerY, CONTENT_W, 8.5, 'S')
    doc.setDrawColor(...goldColor)
    doc.setLineWidth(0.5)
    doc.line(LEFT, headerY + 8.5, RIGHT, headerY + 8.5)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.2)
    doc.setTextColor(...maroonColor)
    doc.text('ITEM', COL_ITEM_X, headerY + 5.7)
    doc.text('CATEGORY', COL_CAT_X, headerY + 5.7)
    doc.text('SIZE', COL_SIZE_X, headerY + 5.7)
    doc.text('QTY', COL_QTY_X, headerY + 5.7, { align: 'right' })
    doc.text('AMOUNT', COL_AMT_X, headerY + 5.7, { align: 'right' })
  }

  drawItemsTableHeader(y)
  y += 8.5

  lineItems.forEach((item, idx) => {
    const kindPrefix = item.itemKind === 'sale' ? '[BUY] ' : '[RENT] '
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.2)
    const nameLines = doc.splitTextToSize(`${kindPrefix}${String(item.name || 'Garment')}`, COL_ITEM_W)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.8)
    const catLines = doc.splitTextToSize(String(item.category || '-'), COL_CAT_W)
    const sizeLines = doc.splitTextToSize(String(item.size || '-'), COL_SIZE_W)

    const maxLines = Math.max(nameLines.length, catLines.length, sizeLines.length, 1)
    const rowH = Math.max(8.5, maxLines * 4.2 + 4)

    if (y + rowH > PAGE_BOTTOM_SAFE) {
      doc.addPage()
      y = 18
      drawItemsTableHeader(y)
      y += 8.5
    }

    if (idx % 2 === 1) {
      doc.setFillColor(...zebraBg)
      doc.rect(LEFT, y, CONTENT_W, rowH, 'F')
    }

    const textStartY = y + 5.2

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.2)
    doc.setTextColor(...inkColor)
    doc.text(nameLines, COL_ITEM_X, textStartY)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.8)
    doc.setTextColor(...mutedColor)
    doc.text(catLines, COL_CAT_X, textStartY)
    doc.text(sizeLines, COL_SIZE_X, textStartY)
    doc.text(String(item.quantity || 1), COL_QTY_X, textStartY, { align: 'right' })

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.2)
    doc.setTextColor(...inkColor)
    doc.text(formatInr(item.amount), COL_AMT_X, textStartY, { align: 'right' })

    doc.setDrawColor(...borderColor)
    doc.setLineWidth(0.25)
    doc.line(LEFT, y + rowH, RIGHT, y + rowH)

    y += rowH
  })

  // -------------------------------------------------------------------------
  // 4. FINANCIAL SUMMARY (Keep refundable deposit strictly separate from Sale/Rent charges)
  // -------------------------------------------------------------------------
  const chargeRows = [
    { label: 'Subtotal (Charges)', value: formatInr(subtotal) },
    ...(discount > 0 ? [{ label: 'Discount', value: `- ${formatInr(discount)}` }] : []),
    ...(isRental && lateFee > 0 ? [{ label: 'Late Fee', value: formatInr(lateFee) }] : []),
    ...(isRental && damageCharge > 0
      ? [{ label: 'Damage Charge', value: formatInr(damageCharge) }]
      : []),
  ]

  const boxW = 92
  const boxX = RIGHT - boxW
  const depositBoxH = isRental && depositAmount > 0 ? 15 : 0
  const summaryBoxH = chargeRows.length * 6.2 + 14 + depositBoxH

  if (y + summaryBoxH + 10 > PAGE_BOTTOM_SAFE) {
    doc.addPage()
    y = 18
  } else {
    y += 7
  }

  doc.setFillColor(...tintBg)
  doc.rect(boxX, y, boxW, summaryBoxH, 'F')
  doc.setDrawColor(...borderColor)
  doc.setLineWidth(0.35)
  doc.rect(boxX, y, boxW, summaryBoxH, 'S')

  let sy = y + 5.8
  chargeRows.forEach((row) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...mutedColor)
    doc.text(row.label, boxX + 4, sy)

    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...inkColor)
    doc.text(row.value, RIGHT - 4, sy, { align: 'right' })
    sy += 6.2
  })

  doc.setDrawColor(...goldColor)
  doc.setLineWidth(0.45)
  doc.line(boxX + 3, sy - 1.5, RIGHT - 3, sy - 1.5)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.2)
  doc.setTextColor(...inkColor)
  doc.text('BILL TOTAL (CHARGES)', boxX + 4, sy + 4.2)

  doc.setFontSize(11.2)
  doc.setTextColor(...maroonColor)
  doc.text(formatInr(netCharges ?? totalAmount), RIGHT - 4, sy + 4.2, { align: 'right' })

  if (isRental && depositAmount > 0) {
    sy += 8.8
    doc.setDrawColor(...borderColor)
    doc.setLineWidth(0.3)
    doc.line(boxX + 3, sy, RIGHT - 3, sy)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8.5)
    doc.setTextColor(...mutedColor)
    doc.text('Security Deposit (Refundable)', boxX + 4, sy + 4.8)

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9.2)
    doc.setTextColor(...inkColor)
    doc.text(formatInr(depositAmount), RIGHT - 4, sy + 4.8, { align: 'right' })

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.2)
    doc.setTextColor(...mutedColor)
    doc.text('Held separately; refunded on safe return.', boxX + 4, sy + 8.5)
  }

  // -------------------------------------------------------------------------
  // 5. FOOTER (Consistent bottom placement on every page, never overlapping)
  // -------------------------------------------------------------------------
  const totalPages = doc.internal.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    const footerY = 274

    doc.setDrawColor(...goldColor)
    doc.setLineWidth(0.35)
    doc.line(LEFT, footerY, RIGHT, footerY)

    doc.setFont('times', 'bold')
    doc.setFontSize(9.5)
    doc.setTextColor(...maroonColor)
    doc.text(
      isRental
        ? `Thank you for renting with ${shopName}`
        : `Thank you for shopping with ${shopName}`,
      105,
      footerY + 5.5,
      { align: 'center' }
    )

    const footerContact = [
      city,
      phone ? `Phone: ${phone}` : '',
      instagram ? `Instagram: ${instagram}` : '',
    ]
      .filter(Boolean)
      .join('  |  ')

    if (footerContact) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.setTextColor(...mutedColor)
      doc.text(footerContact, 105, footerY + 10.5, { align: 'center' })
    }

    if (totalPages > 1) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7.5)
      doc.setTextColor(...mutedColor)
      doc.text(`Page ${p} of ${totalPages}`, RIGHT, footerY + 10.5, { align: 'right' })
    }
  }

  return { doc, invoiceNumber, subtotal, discount, totalAmount }
}

export async function generateInvoicePdf(booking, invoiceOrNumber, shopOverrides = null) {
  const logoDataUrl = await loadInvoiceLogoDataUrl()
  const { doc, invoiceNumber } = buildInvoicePdfDoc(
    booking,
    invoiceOrNumber,
    shopOverrides,
    logoDataUrl
  )
  const fileName = `Invoice_${invoiceNumber}.pdf`
  const blob = doc.output('blob')
  const blobUrl = URL.createObjectURL(blob)

  let revokeScheduled = false
  try {
    const isIosSafari =
      typeof navigator !== 'undefined' &&
      /iP(ad|hone|od)/i.test(navigator.userAgent || '') &&
      !/CriOS|FxiOS|EdgiOS/i.test(navigator.userAgent || '')

    if (isIosSafari) {
      const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer')
      if (!opened) {
        return { fileName, fallbackOpened: false, blocked: true, blobUrl }
      }
      revokeScheduled = true
      return { fileName, fallbackOpened: true, blocked: false, blobUrl }
    }

    const link = document.createElement('a')
    if (typeof link.download === 'undefined') {
      const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer')
      if (!opened) {
        return { fileName, fallbackOpened: false, blocked: true, blobUrl }
      }
      revokeScheduled = true
      return { fileName, fallbackOpened: true, blocked: false, blobUrl }
    }

    link.href = blobUrl
    link.download = fileName
    link.rel = 'noopener noreferrer'
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    revokeScheduled = true
    return { fileName, fallbackOpened: false, blocked: false, blobUrl }
  } finally {
    if (revokeScheduled) {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(blobUrl)
        } catch {
          // Ignore revoke errors
        }
      }, 60_000)
    }
  }
}
