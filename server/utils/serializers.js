import { z } from 'zod'
import { getConfig } from '../config.js'
import { AppError } from '../middleware/errorHandler.js'
import { normalizeSizesList } from './sizes.js'

const uuidSchema = z.string().uuid()

export function assertUuid(value, label = 'id') {
  const parsed = uuidSchema.safeParse(value)
  if (!parsed.success) {
    throw new AppError(400, `Invalid ${label} format`)
  }
  return parsed.data
}

export function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&')
}

export function isValidIsoDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  )
}

/**
 * Extract a 10-digit phone number from raw input, rejecting non-phone characters
 * or digit lengths outside 10 digits (with optional leading 0 or 91 country code).
 */
export function extractTenDigitPhone(rawPhone) {
  const trimmed = String(rawPhone ?? '').trim()
  if (!trimmed || !/^[\d\s+\-().]+$/.test(trimmed)) {
    return null
  }
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length === 10) {
    return digits
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1)
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2)
  }
  return null
}

export function normalizePhone(rawPhone) {
  const tenDigit = extractTenDigitPhone(rawPhone)
  if (!tenDigit) {
    throw new AppError(400, 'Phone number must be a valid 10-digit number')
  }
  return tenDigit
}

export function getImageKitEndpoint() {
  return getConfig().imagekitUrlEndpoint
}

export function extractPhotoKey(photoUrl) {
  if (photoUrl === null || photoUrl === undefined || String(photoUrl).trim() === '') {
    return { photo_key: null, legacy_photo_url: null }
  }

  const trimmed = String(photoUrl).trim()
  const endpoint = getImageKitEndpoint()

  if (endpoint && (trimmed === endpoint || trimmed.startsWith(`${endpoint}/`))) {
    const remainder = trimmed.slice(endpoint.length)
    const keyWithoutQuery = remainder.split('?')[0].split('#')[0]
    return {
      photo_key: keyWithoutQuery.startsWith('/') ? keyWithoutQuery : `/${keyWithoutQuery}`,
      legacy_photo_url: null,
    }
  }

  if (trimmed.startsWith('/')) {
    const keyWithoutQuery = trimmed.split('?')[0].split('#')[0]
    return { photo_key: keyWithoutQuery, legacy_photo_url: null }
  }

  return { photo_key: null, legacy_photo_url: trimmed }
}

export function buildFullPhotoUrl(photoKey, legacyPhotoUrl = null) {
  if (photoKey) {
    const trimmed = String(photoKey).trim()
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed
    }
    const normalizedKey = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
    // Local static site assets served from public/ bypass ImageKit prefixing
    if (
      normalizedKey.startsWith('/brand/') ||
      normalizedKey.startsWith('/images/') ||
      normalizedKey.startsWith('/hero/') ||
      normalizedKey.startsWith('/categories/')
    ) {
      return normalizedKey
    }
    const endpoint = getImageKitEndpoint()
    if (!endpoint) return null
    return `${endpoint}${normalizedKey}`
  }
  return legacyPhotoUrl ?? null
}

export function formatCategory(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    slug: row.slug ?? null,
    image_key: row.image_key ?? null,
    image_url: row.image_key ? buildFullPhotoUrl(row.image_key) : null,
    is_active: row.is_active !== undefined ? Boolean(row.is_active) : true,
    sort_order: Number(row.sort_order ?? 0),
    ...(row.product_count !== undefined ? { product_count: Number(row.product_count ?? 0) } : {}),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

function buildPieceSizeState(row) {
  const rawAvailability =
    row.size_availability && typeof row.size_availability === 'object' ? row.size_availability : {}
  const baseSizes = normalizeSizesList(
    Array.isArray(row.available_sizes) && row.available_sizes.length > 0
      ? row.available_sizes
      : row.size || ''
  )
  const combinedSizes = normalizeSizesList([...baseSizes, ...Object.keys(rawAvailability)])
  const sizeOptions = combinedSizes.map((sz) => {
    const hasExplicit = Object.prototype.hasOwnProperty.call(rawAvailability, sz)
    const isAvail = hasExplicit ? Boolean(rawAvailability[sz]) : baseSizes.includes(sz)
    return { size: sz, available: isAvail }
  })
  const availableSizes = sizeOptions.filter((o) => o.available).map((o) => o.size)
  const sizeAvailability = Object.fromEntries(sizeOptions.map((o) => [o.size, o.available]))
  return { sizeOptions, availableSizes, sizeAvailability }
}

export function formatPiecePhoto(row) {
  if (!row) return null
  return {
    id: row.id,
    photo_key: row.photo_key,
    url: buildFullPhotoUrl(row.photo_key),
    alt_text: row.alt_text ?? null,
    sort_order: Number(row.sort_order ?? 0),
  }
}

export function formatSettings(row) {
  if (!row) return null
  return {
    id: Number(row.id),
    late_fee_per_day: Number(row.late_fee_per_day),
    late_fee_grace_days: Number(row.late_fee_grace_days),
    default_rental_days: Number(row.default_rental_days),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatPiece(row) {
  if (!row) return null
  const photos = Array.isArray(row.photos) ? row.photos.map(formatPiecePhoto) : []
  const effectiveKey = row.photo_key ?? photos[0]?.photo_key ?? null
  const photoUrl = buildFullPhotoUrl(effectiveKey, row.legacy_photo_url)
  const derivedStatus =
    row.status ||
    row.derived_status ||
    (row.operational_status === 'in_cleaning' ? 'in_cleaning' : 'available')

  const rawListingType = row.listing_type ?? 'both'
  const availableForRent =
    row.available_for_rent !== undefined
      ? Boolean(row.available_for_rent)
      : rawListingType === 'rent' || rawListingType === 'both'
  const availableForSale =
    row.available_for_sale !== undefined
      ? Boolean(row.available_for_sale)
      : rawListingType === 'sale' || rawListingType === 'both'
  const listingType =
    availableForRent && availableForSale ? 'both' : availableForRent ? 'rent' : 'sale'

  const rentPrice =
    row.rent_price !== null && row.rent_price !== undefined ? Number(row.rent_price) : null
  const salePrice =
    row.sale_price !== null && row.sale_price !== undefined ? Number(row.sale_price) : null
  const saleDiscount = Number(row.sale_discount ?? 0)
  const stockQuantity = Number(row.stock_quantity ?? (row.is_sold_out ? 0 : 1))
  const activeRentalCount = Number(row.active_rental_count ?? 0)
  const reservedRentalCount = Number(row.reserved_rental_count ?? 0)
  const openRentalCount = activeRentalCount + reservedRentalCount
  const availableSaleUnits =
    row.is_sold_out || row.operational_status !== 'active' || !availableForSale
      ? 0
      : Math.max(0, stockQuantity - openRentalCount)
  const availableRentUnits =
    row.is_sold_out || row.operational_status !== 'active' || !availableForRent
      ? 0
      : Math.max(0, stockQuantity - activeRentalCount)

  const { sizeOptions, availableSizes, sizeAvailability } = buildPieceSizeState(row)
  const displaySize = availableSizes.length > 0 ? availableSizes.join(', ') : (String(row.size || '').trim() || '')

  return {
    id: row.id,
    sku: row.sku,
    slug: row.slug ?? null,
    name: row.name,
    category: row.category_name ?? row.category ?? null,
    category_id: row.category_id,
    category_slug: row.category_slug ?? null,
    size: displaySize,
    available_sizes: availableSizes,
    size_availability: sizeAvailability,
    size_options: sizeOptions,
    color: row.color ?? null,
    description: row.description ?? null,
    public_description: row.public_description ?? null,
    available_for_rent: availableForRent,
    available_for_sale: availableForSale,
    listing_type: listingType,
    is_published: Boolean(row.is_published),
    published_at: row.published_at ?? null,
    is_featured: Boolean(row.is_featured),
    is_sold_out: Boolean(row.is_sold_out),
    stock_quantity: stockQuantity,
    active_rental_count: activeRentalCount,
    reserved_rental_count: reservedRentalCount,
    available_sale_units: availableSaleUnits,
    available_rent_units: availableRentUnits,
    transaction_count: Number(row.transaction_count ?? 0),
    active_booking_count: Number(row.active_booking_count ?? openRentalCount),
    active_booking_refs: Array.isArray(row.active_booking_refs) ? row.active_booking_refs : [],
    overlapping_bookings: Array.isArray(row.overlapping_bookings) ? row.overlapping_bookings : [],
    display_order: Number(row.display_order ?? 0),
    rent_price: rentPrice,
    sale_price: salePrice,
    sale_discount: saleDiscount,
    needs_sale_price: availableForSale && !(Number(salePrice) > 0),
    needs_rent_price: availableForRent && !(Number(rentPrice) > 0),
    default_deposit: Number(row.default_deposit ?? 0),
    purchase_price:
      row.purchase_price !== null && row.purchase_price !== undefined
        ? Number(row.purchase_price)
        : null,
    photo_key: effectiveKey,
    photo_url: photoUrl,
    photo_count: Number(row.photo_count ?? (photos.length > 0 ? photos.length : photoUrl ? 1 : 0)),
    photos,
    condition_notes: row.condition_notes ?? null,
    operational_status: row.operational_status,
    status: derivedStatus,
    archived_at: row.archived_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatHeroSlide(row) {
  if (!row) return null
  return {
    id: row.id,
    placement: row.placement || 'homepage',
    image_key: row.image_key,
    image_url: buildFullPhotoUrl(row.image_key),
    mobile_image_key: row.mobile_image_key ?? null,
    mobile_image_url: row.mobile_image_key ? buildFullPhotoUrl(row.mobile_image_key) : null,
    headline: row.headline,
    subheadline: row.subheadline ?? null,
    cta_label: row.cta_label ?? null,
    link_type: row.link_type,
    link_value: row.link_value ?? null,
    sort_order: Number(row.sort_order ?? 0),
    is_active: Boolean(row.is_active),
    starts_at: row.starts_at ?? null,
    ends_at: row.ends_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatPublicHeroSlide(row) {
  if (!row) return null
  return {
    id: row.id,
    placement: row.placement || 'homepage',
    image_key: row.image_key,
    image_url: buildFullPhotoUrl(row.image_key),
    mobile_image_key: row.mobile_image_key ?? null,
    mobile_image_url: row.mobile_image_key ? buildFullPhotoUrl(row.mobile_image_key) : null,
    headline: row.headline,
    subheadline: row.subheadline ?? null,
    cta_label: row.cta_label ?? null,
    link_type: row.link_type,
    link_value: row.link_value ?? null,
    sort_order: Number(row.sort_order ?? 0),
  }
}

export function formatSiteSettings(row) {
  if (!row) return null
  return {
    id: Number(row.id),
    shop_name: row.shop_name,
    tagline: row.tagline ?? '',
    phone: row.phone ?? '',
    whatsapp_number: row.whatsapp_number ?? '',
    email: row.email ?? '',
    address: row.address ?? '',
    city: row.city ?? '',
    opening_hours: row.opening_hours ?? '',
    maps_url: row.maps_url ?? '',
    instagram_url: row.instagram_url ?? '',
    about_text: row.about_text ?? '',
    hero_fallback_headline: row.hero_fallback_headline ?? '',
    hero_fallback_subtext: row.hero_fallback_subtext ?? '',
    show_rent_section: Boolean(row.show_rent_section),
    show_prices_publicly: Boolean(row.show_prices_publicly),
    payment_qr_key: row.payment_qr_key ?? null,
    payment_qr_url: row.payment_qr_key ? buildFullPhotoUrl(row.payment_qr_key) : null,
    payment_instructions: row.payment_instructions ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatPublicSiteSettings(row) {
  if (!row) return null
  return {
    shop_name: row.shop_name,
    tagline: row.tagline ?? '',
    phone: row.phone ?? '',
    whatsapp_number: row.whatsapp_number ?? '',
    email: row.email ?? '',
    address: row.address ?? '',
    city: row.city ?? '',
    opening_hours: row.opening_hours ?? '',
    maps_url: row.maps_url ?? '',
    instagram_url: row.instagram_url ?? '',
    about_text: row.about_text ?? '',
    hero_fallback_headline: row.hero_fallback_headline ?? '',
    hero_fallback_subtext: row.hero_fallback_subtext ?? '',
    show_rent_section: Boolean(row.show_rent_section),
    show_prices_publicly: Boolean(row.show_prices_publicly),
    payment_qr_url: row.payment_qr_key ? buildFullPhotoUrl(row.payment_qr_key) : null,
    payment_instructions: row.payment_instructions ?? '',
  }
}

export function formatEnquiry(row) {
  if (!row) return null
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    message: row.message ?? null,
    piece_id: row.piece_id ?? null,
    piece: row.piece_id
      ? {
          id: row.piece_id,
          name: row.piece_name ?? null,
          slug: row.piece_slug ?? null,
          photo_url: row.piece_photo_key ? buildFullPhotoUrl(row.piece_photo_key) : null,
          listing_type: row.piece_listing_type ?? null,
        }
      : null,
    source: row.source,
    intent: row.intent ?? null,
    status: row.status,
    admin_note: row.admin_note ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatPublicReview(row) {
  if (!row) return null
  return {
    id: row.id,
    customer_name: row.customer_name,
    rating: Number(row.rating),
    review_text: row.review_text,
    created_at: row.created_at,
  }
}

export function formatAdminReview(row) {
  if (!row) return null
  return {
    id: row.id,
    customer_name: row.customer_name,
    rating: Number(row.rating),
    review_text: row.review_text,
    contact_info: row.contact_info ?? null,
    status: row.status,
    admin_note: row.admin_note ?? null,
    moderated_at: row.moderated_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatPublicProduct(row, { showPrices = false } = {}) {
  if (!row) return null
  const photos = Array.isArray(row.photos) ? row.photos.map(formatPiecePhoto) : []
  const rawListingType = row.listing_type ?? 'both'
  const availableForRent =
    row.available_for_rent !== undefined
      ? Boolean(row.available_for_rent)
      : rawListingType === 'rent' || rawListingType === 'both'
  const availableForSale =
    row.available_for_sale !== undefined
      ? Boolean(row.available_for_sale)
      : rawListingType === 'sale' || rawListingType === 'both'
  const listingType =
    availableForRent && availableForSale ? 'both' : availableForRent ? 'rent' : 'sale'
  const modes = [
    ...(availableForSale ? ['buy'] : []),
    ...(availableForRent ? ['rent'] : []),
  ]

  const { sizeOptions, availableSizes, sizeAvailability } = buildPieceSizeState(row)
  const displaySize = availableSizes.length > 0 ? availableSizes.join(', ') : null

  const formatted = {
    id: row.id,
    sku: row.sku ?? null,
    slug: row.slug,
    name: row.name,
    category: row.category_name ?? null,
    category_slug: row.category_slug ?? null,
    available_for_rent: availableForRent,
    available_for_sale: availableForSale,
    listing_type: listingType,
    modes,
    is_featured: Boolean(row.is_featured),
    is_sold_out: Boolean(row.is_sold_out) || Number(row.stock_quantity ?? 1) <= 0,
    stock_quantity: Number(row.stock_quantity ?? (row.is_sold_out ? 0 : 1)),
    size: displaySize,
    available_sizes: availableSizes,
    size_availability: sizeAvailability,
    size_options: sizeOptions,
    color: row.color ?? null,
    description: row.public_description ?? row.description ?? null,
    photos,
    cover_url: photos[0]?.url ?? buildFullPhotoUrl(row.photo_key) ?? null,
    created_at: row.created_at ?? null,
    published_at: row.published_at ?? null,
  }

  if (showPrices) {
    formatted.prices = {
      buy:
        availableForSale && row.sale_price !== null && row.sale_price !== undefined
          ? Number(row.sale_price)
          : null,
      buy_discount: availableForSale ? Number(row.sale_discount ?? 0) : 0,
      rent:
        availableForRent && row.rent_price !== null && row.rent_price !== undefined
          ? Number(row.rent_price)
          : null,
    }
  }

  return formatted
}

export function formatCustomer(row) {
  if (!row) return null
  return {
    id: row.id,
    full_name: row.full_name,
    phone: row.phone,
    alt_phone: row.alt_phone ?? null,
    address: row.address ?? null,
    city: row.city ?? null,
    id_proof_type: row.id_proof_type ?? null,
    id_proof_last4: row.id_proof_last4 ?? null,
    notes: row.notes ?? null,
    archived_at: row.archived_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatPayment(row) {
  if (!row) return null
  return {
    id: row.id,
    booking_id: row.booking_id,
    direction: row.direction,
    purpose: row.purpose,
    amount: Number(row.amount),
    method: row.method,
    paid_at: row.paid_at,
    reference: row.reference ?? null,
    note: row.note ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatBooking(row) {
  if (!row) return null
  const depositAmount = Number(row.deposit_amount ?? 0)
  const rawItems = Array.isArray(row.items) ? row.items : []
  const items = rawItems.map((item) => {
    const piecePhotoUrl = buildFullPhotoUrl(item.photo_key, item.legacy_photo_url)
    return {
      id: item.id,
      booking_id: item.booking_id,
      piece_id: item.piece_id,
      item_kind:
        item.item_kind ||
        (row.kind === 'sale' || item.status === 'sold' ? 'sale' : 'rent'),
      rent_price: Number(item.rent_price),
      status: item.status,
      rent_date: item.rent_date,
      due_date: item.due_date,
      condition_on_return: item.condition_on_return ?? null,
      damage_note: item.damage_note ?? null,
      damage_charge: Number(item.damage_charge ?? 0),
      piece: item.piece_name
        ? {
            id: item.piece_id,
            sku: item.piece_sku ?? null,
            name: item.piece_name,
            category: item.piece_category ?? null,
            size: item.piece_size ?? null,
            photo_key: item.photo_key ?? null,
            photo_url: piecePhotoUrl,
            rent_price: Number(item.rent_price),
          }
        : undefined,
    }
  })

  const firstItem = items[0] || null
  const legacyPiece = row.piece
    ? {
        id: row.piece.id,
        sku: row.piece.sku ?? null,
        name: row.piece.name,
        category: row.piece.category,
        size: row.piece.size,
        photo_key: row.piece.photo_key ?? null,
        photo_url: buildFullPhotoUrl(row.piece.photo_key, row.piece.legacy_photo_url),
        rent_price: Number(row.piece.rent_price),
      }
    : firstItem?.piece || null

  const formatted = {
    id: row.id,
    booking_no: row.booking_no,
    idempotency_key: row.idempotency_key ?? null,
    kind: row.kind ?? 'rent',
    customer_id: row.customer_id,
    // Legacy compatibility fields
    piece_id: row.piece_id ?? firstItem?.piece_id ?? legacyPiece?.id ?? null,
    customer_name: row.customer_name ?? row.customer?.full_name ?? null,
    customer_phone: row.customer_phone ?? row.customer?.phone ?? null,
    customer_address: row.customer_address ?? row.customer?.address ?? null,
    rent_date: row.rent_date,
    due_date: row.due_date,
    event_date: row.event_date ?? null,
    deposit_enabled: depositAmount > 0,
    deposit_amount: depositAmount,
    discount: Number(row.discount ?? 0),
    late_fee_per_day: Number(row.late_fee_per_day ?? 0),
    late_fee_charged: Number(row.late_fee_charged ?? 0),
    notes: row.notes ?? null,
    status: row.status,
    picked_up_at: row.picked_up_at ?? null,
    returned_at: row.returned_at ?? null,
    cancelled_at: row.cancelled_at ?? null,
    cancel_reason: row.cancel_reason ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    piece: legacyPiece,
    items,
  }

  if (row.customer) {
    formatted.customer = formatCustomer(row.customer)
  }

  if (row.financials) {
    formatted.financials = {
      booking_id: row.financials.booking_id,
      rent_total: Number(row.financials.rent_total),
      discount: Number(row.financials.discount),
      late_fee: Number(row.financials.late_fee),
      damage_total: Number(row.financials.damage_total),
      charges_total: Number(row.financials.charges_total),
      paid_in_charges: Number(row.financials.paid_in_charges),
      balance_due: Number(row.financials.balance_due),
      deposit_expected: Number(row.financials.deposit_expected),
      deposit_held: Number(row.financials.deposit_held),
      payment_status: row.financials.payment_status,
      overdue_days: Number(row.financials.overdue_days),
    }
  }

  if (Array.isArray(row.payments)) {
    formatted.payments = row.payments.map(formatPayment)
  }

  return formatted
}

export function formatOnlineOrder(row) {
  if (!row) return null
  return {
    id: row.id,
    order_no: row.order_no,
    piece_id: row.piece_id,
    piece_name: row.piece_name,
    piece_sku: row.piece_sku ?? null,
    piece_photo_url: row.piece_photo_key ? buildFullPhotoUrl(row.piece_photo_key) : null,
    selected_size: row.selected_size,
    quantity: Number(row.quantity ?? 1),
    unit_price: Number(row.unit_price ?? 0),
    total_amount: Number(row.total_amount ?? 0),
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    customer_address: row.customer_address ?? null,
    customer_notes: row.customer_notes ?? null,
    upi_reference_id: row.upi_reference_id,
    payment_screenshot_url: row.payment_screenshot_key
      ? buildFullPhotoUrl(row.payment_screenshot_key)
      : null,
    payment_status: row.payment_status,
    verified_by: row.verified_by ?? null,
    verified_at: row.verified_at ?? null,
    verification_note: row.verification_note ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function formatInvoice(row) {
  if (!row) return null
  return {
    id: row.id,
    booking_id: row.booking_id,
    kind: row.kind ?? row.booking_kind ?? 'rent',
    invoice_number: row.invoice_number,
    subtotal: Number(row.subtotal ?? 0),
    discount: Number(row.discount ?? 0),
    late_fee: Number(row.late_fee ?? 0),
    damage_charge: Number(row.damage_charge ?? 0),
    deposit_amount: Number(row.deposit_amount ?? 0),
    total_amount: Number(row.total_amount),
    lines: Array.isArray(row.lines) ? row.lines : [],
    generated_at: row.generated_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}
