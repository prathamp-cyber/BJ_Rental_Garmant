import {
  ApiError,
  UPLOAD_SIGN_TIMEOUT_MS,
  UPLOAD_TIMEOUT_MS,
  isAbortError,
  requestJson,
  requestUpload,
} from './httpClient'
import { evaluateUploadAgainstSpec } from '../config/imageGuidelines'
import { clearPublicApiCache } from './publicApi'
import { emitDataSync } from './sync'

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i
const MAX_IMAGE_BYTES = 25 * 1024 * 1024

let cachedMediaEndpoint = ''

export { ApiError }

function createAbortError() {
  const err = new Error('The request was cancelled.')
  err.name = 'AbortError'
  return err
}

function getCachedMediaEndpoint() {
  return cachedMediaEndpoint
}

function setCachedMediaEndpoint(endpoint) {
  if (!endpoint) return
  cachedMediaEndpoint = endpoint.replace(/\/+$/, '')
}

export function photoUrl(url) {
  if (!url || typeof url !== 'string') return url

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return url
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return url
  }

  // Always serve original unmodified image URL without CDN downscaling or quality reduction
  if (parsed.searchParams.has('tr')) {
    parsed.searchParams.delete('tr')
    return parsed.toString()
  }
  return url
}

async function inspectImageMagicBytes(file) {
  if (!file || typeof file.slice !== 'function') return true
  let buffer
  try {
    buffer = await file.slice(0, 12).arrayBuffer()
  } catch {
    throw new Error('Unable to read the selected image file. Please try another file.')
  }
  const bytes = new Uint8Array(buffer)
  if (bytes.length < 4) {
    throw new Error('Image file appears corrupted or empty.')
  }

  // JPEG: FF D8 FF
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  // WebP: "RIFF" .... "WEBP"
  const isWebp =
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50

  if (!isJpeg && !isPng && !isWebp) {
    throw new Error('Unsupported or corrupted image file. Please select a valid JPEG, PNG, or WebP image.')
  }
  return isJpeg ? 'image/jpeg' : isPng ? 'image/png' : 'image/webp'
}

const ADMIN_CACHE_TTL_MS = 15 * 1000
const adminReadCache = new Map()
const adminInFlight = new Map()

export function invalidateAdminCache() {
  adminReadCache.clear()
  adminInFlight.clear()
}

async function fetchAdminCached(key, fetcher, ttlMs = ADMIN_CACHE_TTL_MS) {
  const existing = adminReadCache.get(key)
  if (existing && Date.now() - existing.fetchedAt < ttlMs) {
    return existing.data
  }
  let promise = adminInFlight.get(key)
  if (!promise) {
    promise = Promise.resolve()
      .then(fetcher)
      .then((data) => {
        adminReadCache.set(key, { data, fetchedAt: Date.now() })
        return data
      })
      .finally(() => {
        adminInFlight.delete(key)
      })
    adminInFlight.set(key, promise)
  }
  return promise
}

async function request(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase()
  const result = await requestJson(`/api${path}`, {
    credentials: 'include',
    cache: 'no-store',
    ...options,
  })
  if (method !== 'GET') {
    invalidateAdminCache()
    clearPublicApiCache()
    emitDataSync({ source: 'admin', domain: path })
  }
  return result
}

export const api = {
  // Auth
  async getMe({ signal } = {}) {
    const payload = await request('/auth/me', {
      suppressUnauthorizedEvent: true,
      signal,
    })
    return payload.user
  },

  async login(email, password, { signal, totpCode } = {}) {
    const body = { email, password }
    if (totpCode) {
      body.totpCode = String(totpCode).trim()
    }
    const payload = await request('/auth/login', {
      method: 'POST',
      suppressUnauthorizedEvent: true,
      signal,
      body: JSON.stringify(body),
    })
    if (payload?.mfaRequired) {
      return { mfaRequired: true }
    }
    return {
      ...payload.user,
      warnings: Array.isArray(payload.warnings) ? payload.warnings : [],
    }
  },

  async logout() {
    invalidateAdminCache()
    await request('/auth/logout', {
      method: 'POST',
      suppressUnauthorizedEvent: true,
    })
  },

  // Inventory Pieces
  async getPaginatedPieces({
    page = 1,
    pageSize = 24,
    search = '',
    category = 'ALL',
    status = 'ALL',
    published = 'ALL',
    listingType = 'ALL',
    mode = 'ALL',
    from,
    to,
    signal,
  } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      search: search || '',
      category: category || 'ALL',
      status: status || 'ALL',
      published: published || 'ALL',
      listingType: listingType || 'ALL',
      mode: mode || 'ALL',
    })
    if (from && to) {
      params.set('from', from)
      params.set('to', to)
    }

    const payload = await request(`/pieces?${params.toString()}`, { signal })
    const totalCount = payload.count ?? 0

    return {
      pieces: payload.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
    }
  },

  async getCategories({ signal } = {}) {
    const payload = await request('/pieces/categories', { signal })
    return ['ALL', ...(payload.data || [])]
  },

  async getCategoriesList({ signal } = {}) {
    const payload = await request('/categories', { signal })
    return payload.data || []
  },

  async createCategory(category) {
    const payload = await request('/categories', {
      method: 'POST',
      body: JSON.stringify(category),
    })
    return payload.data
  },

  async updateCategory(id, updates) {
    const payload = await request(`/categories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
    return payload.data
  },

  async reorderCategories(ids) {
    const payload = await request('/categories/order', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    })
    return payload.data || []
  },

  async getPieceById(id, { signal } = {}) {
    const payload = await request(`/pieces/${encodeURIComponent(id)}`, { signal })
    return payload.data
  },

  async getAvailablePieces({ from, to, signal } = {}) {
    const params = new URLSearchParams()
    if (from && to) {
      params.set('from', from)
      params.set('to', to)
    }
    const qs = params.toString()
    const payload = await request(`/pieces/available${qs ? `?${qs}` : ''}`, { signal })
    return payload.data || []
  },

  async getAvailableSalePieces({ signal } = {}) {
    const payload = await request('/pieces?mode=sale&status=available&pageSize=100', { signal })
    return (payload.data || []).filter(
      (p) =>
        !p.is_sold_out &&
        p.operational_status === 'active' &&
        p.available_for_sale !== false &&
        Number(p.available_sale_units ?? p.stock_quantity ?? 1) > 0
    )
  },

  async createPiece(piece) {
    const body = {
      name: piece.name,
      category: piece.category,
      size: piece.size ?? '',
      status: piece.status || 'available',
    }
    if (piece.sku) {
      body.sku = piece.sku
    }
    if (Array.isArray(piece.available_sizes)) {
      body.available_sizes = piece.available_sizes
    }
    if (piece.size_availability && typeof piece.size_availability === 'object') {
      body.size_availability = piece.size_availability
    }
    if (piece.available_for_rent !== undefined) {
      body.available_for_rent = Boolean(piece.available_for_rent)
    }
    if (piece.available_for_sale !== undefined) {
      body.available_for_sale = Boolean(piece.available_for_sale)
    }
    if (piece.sale_price !== undefined) {
      body.sale_price =
        piece.sale_price === '' || piece.sale_price === null ? null : parseFloat(piece.sale_price)
    }
    if (piece.sale_discount !== undefined) {
      body.sale_discount =
        piece.sale_discount === '' || piece.sale_discount === null
          ? 0
          : parseFloat(piece.sale_discount)
    }
    if (piece.rent_price !== undefined) {
      body.rent_price =
        piece.rent_price === '' || piece.rent_price === null ? null : parseFloat(piece.rent_price)
    }
    if (piece.default_deposit !== undefined) {
      body.default_deposit =
        piece.default_deposit === '' || piece.default_deposit === null
          ? 0
          : parseFloat(piece.default_deposit)
    }
    if (piece.stock_quantity !== undefined && piece.stock_quantity !== '') {
      body.stock_quantity = Number(piece.stock_quantity)
    }
    if (piece.color !== undefined) {
      body.color = piece.color ? piece.color : null
    }
    if (Array.isArray(piece.photos)) {
      body.photos = piece.photos
    } else if (piece.photo_url !== undefined) {
      body.photo_url = piece.photo_url || null
    }
    if (piece.listing_type !== undefined) body.listing_type = piece.listing_type
    if (piece.is_published !== undefined) body.is_published = Boolean(piece.is_published)
    if (piece.is_featured !== undefined) body.is_featured = Boolean(piece.is_featured)
    if (piece.is_sold_out !== undefined) body.is_sold_out = Boolean(piece.is_sold_out)
    if (piece.public_description !== undefined) {
      body.public_description = piece.public_description ? piece.public_description : null
    }
    if (piece.display_order !== undefined) body.display_order = Number(piece.display_order)

    const payload = await request('/pieces', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    if (payload.data && Array.isArray(payload.warnings) && payload.warnings.length > 0) {
      Object.defineProperty(payload.data, '_warnings', { value: payload.warnings, enumerable: false })
    }
    return payload.data
  },

  async updatePiece(id, piece) {
    const updatePayload = {}
    if (piece.sku !== undefined && piece.sku !== '') updatePayload.sku = piece.sku
    if (piece.name !== undefined) updatePayload.name = piece.name
    if (piece.category !== undefined) updatePayload.category = piece.category
    if (piece.size !== undefined) updatePayload.size = piece.size
    if (Array.isArray(piece.available_sizes)) {
      updatePayload.available_sizes = piece.available_sizes
    }
    if (piece.size_availability && typeof piece.size_availability === 'object') {
      updatePayload.size_availability = piece.size_availability
    }
    if (piece.available_for_rent !== undefined) {
      updatePayload.available_for_rent = Boolean(piece.available_for_rent)
    }
    if (piece.available_for_sale !== undefined) {
      updatePayload.available_for_sale = Boolean(piece.available_for_sale)
    }
    if (piece.color !== undefined) {
      updatePayload.color = piece.color ? piece.color : null
    }
    if (piece.sale_price !== undefined) {
      updatePayload.sale_price =
        piece.sale_price === '' || piece.sale_price === null ? null : parseFloat(piece.sale_price)
    }
    if (piece.sale_discount !== undefined) {
      updatePayload.sale_discount =
        piece.sale_discount === '' || piece.sale_discount === null
          ? 0
          : parseFloat(piece.sale_discount)
    }
    if (piece.rent_price !== undefined) {
      updatePayload.rent_price =
        piece.rent_price === '' || piece.rent_price === null ? null : parseFloat(piece.rent_price)
    }
    if (piece.default_deposit !== undefined) {
      updatePayload.default_deposit =
        piece.default_deposit === '' || piece.default_deposit === null
          ? 0
          : parseFloat(piece.default_deposit)
    }
    if (piece.stock_quantity !== undefined && piece.stock_quantity !== '') {
      updatePayload.stock_quantity = Number(piece.stock_quantity)
    }
    if (piece.status !== undefined) updatePayload.status = piece.status
    if (Array.isArray(piece.photos)) {
      updatePayload.photos = piece.photos
    } else if (piece.photo_url !== undefined) {
      updatePayload.photo_url = piece.photo_url || null
    }
    if (piece.listing_type !== undefined) updatePayload.listing_type = piece.listing_type
    if (piece.is_published !== undefined) updatePayload.is_published = Boolean(piece.is_published)
    if (piece.is_featured !== undefined) updatePayload.is_featured = Boolean(piece.is_featured)
    if (piece.is_sold_out !== undefined) updatePayload.is_sold_out = Boolean(piece.is_sold_out)
    if (piece.public_description !== undefined) {
      updatePayload.public_description = piece.public_description ? piece.public_description : null
    }
    if (piece.display_order !== undefined) updatePayload.display_order = Number(piece.display_order)

    const payload = await request(`/pieces/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updatePayload),
    })
    if (payload.data && Array.isArray(payload.warnings) && payload.warnings.length > 0) {
      Object.defineProperty(payload.data, '_warnings', { value: payload.warnings, enumerable: false })
    }
    return payload.data
  },

  async deletePiece(id, { force = false } = {}) {
    const suffix = force ? '?force=true' : ''
    return request(`/pieces/${encodeURIComponent(id)}${suffix}`, {
      method: 'DELETE',
    })
  },

  async replacePiecePhotos(id, photos) {
    const payload = await request(`/pieces/${encodeURIComponent(id)}/photos`, {
      method: 'PUT',
      body: JSON.stringify({ photos }),
    })
    return payload.data
  },

  async bulkPiecesAction(ids, action) {
    const payload = await request('/pieces/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids, action }),
    })
    return payload.data
  },

  // Customers
  async getCustomers({ page = 1, pageSize = 10, search = '', signal } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      search: search || '',
    })
    const payload = await request(`/customers?${params.toString()}`, { signal })
    return payload.data || []
  },

  async lookupCustomerByPhone(phone, { signal } = {}) {
    try {
      const payload = await request(
        `/customers/lookup?phone=${encodeURIComponent(phone)}`,
        { signal }
      )
      return payload.data || null
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return null
      }
      throw err
    }
  },

  // Shop Settings
  async getShopSettings({ signal } = {}) {
    return fetchAdminCached('/settings', async () => {
      const payload = await request('/settings', { signal })
      return payload.data
    })
  },

  // Bookings
  async getPaginatedBookings({
    page = 1,
    pageSize = 24,
    search = '',
    kind = 'ALL',
    status = 'ALL',
    quickFilter = 'ALL',
    period = 'ALL',
    deposit = 'ALL',
    signal,
  } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      search: search || '',
      kind: kind || 'ALL',
      status: status || 'ALL',
      quickFilter: quickFilter || 'ALL',
      period: period || 'ALL',
      deposit: deposit || 'ALL',
    })

    const payload = await request(`/bookings?${params.toString()}`, { signal })
    const totalCount = payload.count ?? 0

    return {
      bookings: payload.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
      summary: payload.summary || { totalCharges: 0, totalDepositHeld: 0 },
      counts: payload.counts || {
        todayPickups: 0,
        todayReturns: 0,
        overdue: 0,
        balancePending: 0,
      },
    }
  },

  async getBookingById(id, { signal } = {}) {
    const payload = await request(`/bookings/${encodeURIComponent(id)}`, { signal })
    return payload.data
  },

  async getPieceBookings(pieceId, { signal } = {}) {
    const payload = await request(`/bookings/by-piece/${encodeURIComponent(pieceId)}`, { signal })
    return payload.data || []
  },

  async createBooking(booking) {
    const hasRentItems =
      booking.kind === 'rent' ||
      booking.kind === 'mixed' ||
      (Array.isArray(booking.items) && booking.items.some((i) => i.kind === 'rent'))

    const body = {
      kind: booking.kind || (hasRentItems ? 'rent' : 'sale'),
      discount: booking.discount ? parseFloat(booking.discount) : 0,
      notes: booking.notes || null,
    }
    if (booking.idempotency_key) {
      body.idempotency_key = booking.idempotency_key
    }
    if (Array.isArray(booking.items) && booking.items.length > 0) {
      body.items = booking.items
    } else if (booking.piece_id) {
      body.piece_id = booking.piece_id
    }
    if (booking.customer_id) {
      body.customer_id = booking.customer_id
    } else {
      body.customer_name = booking.customer_name
      body.customer_phone = booking.customer_phone
      body.customer_address = booking.customer_address || null
    }
    if (booking.rent_date) body.rent_date = booking.rent_date
    if (booking.due_date) body.due_date = booking.due_date
    if (hasRentItems) {
      body.deposit_enabled = Boolean(booking.deposit_enabled)
      body.deposit_amount =
        booking.deposit_enabled && booking.deposit_amount !== '' && booking.deposit_amount !== null
          ? parseFloat(booking.deposit_amount)
          : 0
    }
    if (Array.isArray(booking.payments) && booking.payments.length > 0) {
      body.payments = booking.payments
    }

    const payload = await request('/bookings', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    return payload.data
  },

  async pickupBooking(bookingId) {
    const payload = await request(`/bookings/${encodeURIComponent(bookingId)}/pickup`, {
      method: 'POST',
    })
    return payload.data
  },

  async returnBooking(bookingId, returnData = {}) {
    const payload = await request(`/bookings/${encodeURIComponent(bookingId)}/return`, {
      method: 'POST',
      body: JSON.stringify(returnData),
    })
    return payload.data
  },

  async markBookingAsReturned(bookingId, returnData = {}) {
    return this.returnBooking(bookingId, returnData)
  },

  async cancelBooking(bookingId, cancelReason = null) {
    const payload = await request(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ cancel_reason: cancelReason || null }),
    })
    return payload.data
  },

  async addBookingPayment(bookingId, payment) {
    const payload = await request(`/bookings/${encodeURIComponent(bookingId)}/payments`, {
      method: 'POST',
      body: JSON.stringify(payment),
    })
    return payload.data
  },

  async updateBooking(bookingId, updates) {
    const payload = await request(`/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
    return payload.data
  },

  async getOverdueBookings({ signal } = {}) {
    const payload = await request('/bookings/overdue', { signal })
    return payload.data || []
  },

  // Dashboard
  async getDashboardStats({ signal } = {}) {
    return fetchAdminCached('/dashboard/stats', async () => {
      const payload = await request('/dashboard/stats', { signal })
      return payload.data
    })
  },

  // Invoices
  async getInvoiceByBookingId(bookingId, { signal } = {}) {
    try {
      const payload = await request(`/invoices/by-booking/${encodeURIComponent(bookingId)}`, { signal })
      return payload.data || null
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        return null
      }
      throw err
    }
  },

  async createInvoice({ booking_id }) {
    const payload = await request('/invoices', {
      method: 'POST',
      body: JSON.stringify({ booking_id }),
    })
    return payload.data
  },

  // Website CMS: Hero Slides
  async getHeroSlides({ signal } = {}) {
    const payload = await request('/hero-slides', { signal })
    return payload.data || []
  },

  async createHeroSlide(slide) {
    const payload = await request('/hero-slides', {
      method: 'POST',
      body: JSON.stringify(slide),
    })
    return payload.data
  },

  async updateHeroSlide(id, slide) {
    const payload = await request(`/hero-slides/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(slide),
    })
    return payload.data
  },

  async reorderHeroSlides(ids) {
    const payload = await request('/hero-slides/order', {
      method: 'PUT',
      body: JSON.stringify({ ids }),
    })
    return payload.data || []
  },

  async deleteHeroSlide(id) {
    return request(`/hero-slides/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  // Website CMS: Site Settings
  async getSiteSettings({ signal } = {}) {
    return fetchAdminCached('/site-settings', async () => {
      const payload = await request('/site-settings', { signal })
      return payload.data
    })
  },

  async updateSiteSettings(settings) {
    const payload = await request('/site-settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    })
    return payload.data
  },

  // Website CMS: Enquiries
  async getEnquiries({
    page = 1,
    pageSize = 24,
    status = 'ALL',
    intent = 'ALL',
    search = '',
    signal,
  } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      status: status || 'ALL',
      intent: intent || 'ALL',
      search: search || '',
    })
    const payload = await request(`/enquiries?${params.toString()}`, { signal })
    const totalCount = payload.count ?? 0
    return {
      enquiries: payload.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
    }
  },

  async getNewEnquiriesCount({ signal } = {}) {
    return fetchAdminCached('/enquiries/count/new', async () => {
      const payload = await request('/enquiries/count/new', { signal })
      return payload.data?.count ?? 0
    })
  },

  async updateEnquiry(id, updates) {
    const payload = await request(`/enquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
    return payload.data
  },

  // Website CMS: Customer Reviews
  async getReviews({ page = 1, pageSize = 20, status = 'pending', search = '', signal } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      status: status || 'pending',
      search: search || '',
    })
    const payload = await request(`/reviews?${params.toString()}`, { signal })
    const totalCount = payload.count ?? 0
    return {
      reviews: payload.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
      counts: payload.counts || { pending: 0, approved: 0, rejected: 0, all: 0 },
    }
  },

  async getPendingReviewsCount({ signal } = {}) {
    return fetchAdminCached('/reviews/count/pending', async () => {
      const payload = await request('/reviews/count/pending', { signal })
      return payload.data?.count ?? 0
    })
  },

  async updateReview(id, updates) {
    const payload = await request(`/reviews/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })
    return payload.data
  },

  async deleteReview(id) {
    return request(`/reviews/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
  },

  // Online QR Orders
  async getOrders({ page = 1, pageSize = 24, status = 'ALL', search = '', signal } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      status: status || 'ALL',
      search: search || '',
    })
    const payload = await request(`/orders?${params.toString()}`, { signal })
    const totalCount = payload.count ?? 0
    return {
      orders: payload.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
    }
  },

  async getPendingOrdersCount({ signal } = {}) {
    return fetchAdminCached('/orders/count/pending', async () => {
      const payload = await request('/orders/count/pending', { signal })
      return payload.data?.count ?? 0
    })
  },

  async updateOrderStatus(id, { payment_status, verification_note = null }) {
    const payload = await request(`/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ payment_status, verification_note }),
    })
    return payload.data
  },

  // Image upload (validate -> authorized direct upload of original unmodified file bytes)
  validatePhotoFile(file) {
    if (!file) return
    const mime = String(file.type || '').toLowerCase()
    const hasAllowedMime = ALLOWED_IMAGE_TYPES.includes(mime)
    const hasAllowedExtWhenEmpty = mime === '' && ALLOWED_IMAGE_EXT_RE.test(file.name || '')
    if (!hasAllowedMime && !hasAllowedExtWhenEmpty) {
      throw new Error('Unsupported file format. Please upload a JPEG, PNG, or WebP image.')
    }
    if (!(file.size > 0)) {
      throw new Error('Selected image file appears empty or unreadable.')
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new Error('Image file size must be 25MB or less.')
    }
  },

  async validatePhotoContent(file) {
    this.validatePhotoFile(file)
    return inspectImageMagicBytes(file)
  },

  async inspectPhotoDimensions(file) {
    if (typeof window === 'undefined' || typeof Image === 'undefined') {
      return { width: null, height: null }
    }
    const objectUrl = URL.createObjectURL(file)
    try {
      const dims = await new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => {
          const w = Number(img.naturalWidth || 0)
          const h = Number(img.naturalHeight || 0)
          if (w <= 0 || h <= 0) {
            reject(new Error('Image file appears unreadable or corrupted.'))
            return
          }
          resolve({ width: w, height: h })
        }
        img.onerror = () => reject(new Error('Image file appears unreadable or corrupted.'))
        img.src = objectUrl
      })
      return dims
    } finally {
      URL.revokeObjectURL(objectUrl)
    }
  },

  async validatePhotoForPlacement(file, placement = 'product') {
    const mime = await this.validatePhotoContent(file)
    const { width, height } = await this.inspectPhotoDimensions(file)
    const evaluation = evaluateUploadAgainstSpec(file, width, height, placement)
    return { mime, ...evaluation }
  },

  async uploadPiecePhoto(file, { signal, onProgress, returnDetails = false } = {}) {
    if (!file) return null
    if (signal?.aborted) throw createAbortError()

    const detectedMime = await this.validatePhotoContent(file)
    if (signal?.aborted) throw createAbortError()
    onProgress?.(null)

    const resolvedMime =
      detectedMime ||
      (String(file.type || '').toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : String(file.type || '').toLowerCase()) ||
      'image/jpeg'

    let signData
    try {
      const signPayload = await request('/uploads/sign', {
        method: 'POST',
        signal,
        timeoutMs: UPLOAD_SIGN_TIMEOUT_MS,
        retryable: true,
        body: JSON.stringify({
          contentType: resolvedMime,
          size: file.size,
        }),
      })
      signData = signPayload.data
    } catch (err) {
      if (isAbortError(err)) throw err
      if (err instanceof ApiError && err.status === 503) {
        throw new Error(
          'Photo uploads are temporarily unavailable. You can still save the garment without a photo.'
        )
      }
      if (err instanceof ApiError && err.status === 401) {
        throw err
      }
      if (err instanceof ApiError && err.kind === 'offline') {
        throw err
      }
      throw new Error('Image upload failed. Please try again.')
    }

    if (signal?.aborted) throw createAbortError()
    setCachedMediaEndpoint(signData.urlEndpoint)

    const ext = resolvedMime === 'image/webp'
      ? 'webp'
      : resolvedMime === 'image/png'
        ? 'png'
        : 'jpg'
    const randomId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    const randomFileName = `${randomId}.${ext}`

    // Upload the exact original File bytes without re-encoding or resizing
    const formData = new FormData()
    formData.append('file', file, randomFileName)
    formData.append('fileName', randomFileName)
    formData.append('publicKey', signData.publicKey)
    formData.append('token', signData.token)
    formData.append('expire', String(signData.expire))
    formData.append('signature', signData.signature)
    formData.append('useUniqueFileName', 'true')
    formData.append('folder', signData.folder)

    const uploadPayload = await requestUpload(signData.uploadUrl, formData, {
      signal,
      timeoutMs: UPLOAD_TIMEOUT_MS,
      onProgress,
    })

    if (returnDetails) {
      return {
        url: uploadPayload.url,
        fileId: uploadPayload.fileId || null,
        width: uploadPayload.width ?? null,
        height: uploadPayload.height ?? null,
      }
    }
    return uploadPayload.url
  },

  async cleanupUploadedPhoto(fileId) {
    if (!fileId) return { deleted: false }
    try {
      return await request('/uploads/cleanup', {
        method: 'POST',
        body: JSON.stringify({ fileId }),
      })
    } catch {
      return { deleted: false }
    }
  },
}
