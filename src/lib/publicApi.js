import {
  ApiError,
  UPLOAD_SIGN_TIMEOUT_MS,
  UPLOAD_TIMEOUT_MS,
  requestJson,
  requestUpload,
} from './httpClient'
import { emitDataSync, subscribeDataSync } from './sync'

const CACHE_TTL_MS = 60 * 1000
const responseCache = new Map()
const inFlightRequests = new Map()

function buildProductsKey({
  page = 1,
  pageSize = 24,
  category = 'ALL',
  listingType = 'ALL',
  mode = 'ALL',
  featured = 'ALL',
  search = '',
  sizes = '',
  sort = 'featured',
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    category: category || 'ALL',
    listingType: listingType || 'ALL',
    mode: mode || 'ALL',
    featured: featured || 'ALL',
    search: search || '',
    sort: sort || 'featured',
  })
  if (sizes) {
    params.set('sizes', sizes)
  }
  return `/products?${params.toString()}`
}

async function publicGet(path, { timeoutMs } = {}) {
  return requestJson(`/api/public${path}`, {
    method: 'GET',
    cache: 'no-cache',
    timeoutMs,
    suppressUnauthorizedEvent: true,
  })
}

async function fetchWithKeyedCache(key, fetcher, { forceRevalidate = false } = {}) {
  const existing = responseCache.get(key)
  const now = Date.now()
  if (existing && !forceRevalidate && now - existing.fetchedAt < CACHE_TTL_MS) {
    return existing.data
  }

  let promise = inFlightRequests.get(key)
  if (!promise) {
    promise = Promise.resolve()
      .then(fetcher)
      .then((data) => {
        responseCache.set(key, { data, fetchedAt: Date.now() })
        return data
      })
      .finally(() => {
        inFlightRequests.delete(key)
      })
    inFlightRequests.set(key, promise)
  }

  return promise
}

function readCachedEntry(key) {
  const entry = responseCache.get(key)
  if (!entry) return null
  return {
    data: entry.data,
    fetchedAt: entry.fetchedAt,
    isFresh: Date.now() - entry.fetchedAt < CACHE_TTL_MS,
  }
}

let lastMutationVersion = 0

if (typeof window !== 'undefined') {
  subscribeDataSync((detail) => {
    if (detail?.source === 'admin' || detail?.domain) {
      responseCache.clear()
      inFlightRequests.clear()
      lastMutationVersion = Date.now()
    }
  })
}

export function subscribeVisibilityRevalidate(onStaleVisible, staleMs = CACHE_TTL_MS) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {}
  let lastCheckedAt = Date.now()

  const maybeRevalidate = (force = false) => {
    const now = Date.now()
    if (force || lastMutationVersion > lastCheckedAt || now - lastCheckedAt >= staleMs) {
      lastCheckedAt = now
      onStaleVisible()
    }
  }

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      maybeRevalidate(true)
    }
  }

  const handleFocus = () => {
    maybeRevalidate(true)
  }

  const unsubscribeSync = subscribeDataSync((detail) => {
    if (detail?.source === 'admin' || detail?.domain === 'public_order') {
      maybeRevalidate(true)
    }
  })

  document.addEventListener('visibilitychange', handleVisibility)
  window.addEventListener('focus', handleFocus)
  return () => {
    unsubscribeSync()
    document.removeEventListener('visibilitychange', handleVisibility)
    window.removeEventListener('focus', handleFocus)
  }
}

export function clearPublicApiCache() {
  responseCache.clear()
  inFlightRequests.clear()
}

export { ApiError }

export const publicApi = {
  getCachedHome() {
    return readCachedEntry('/home')
  },

  async getHome({ forceRevalidate = false } = {}) {
    return fetchWithKeyedCache(
      '/home',
      async () => {
        const payload = await publicGet('/home')
        return payload.data
      },
      { forceRevalidate }
    )
  },

  async getSettings({ forceRevalidate = false } = {}) {
    return fetchWithKeyedCache(
      '/settings',
      async () => {
        const payload = await publicGet('/settings')
        return payload.data
      },
      { forceRevalidate }
    )
  },

  getCachedPageBanners() {
    return readCachedEntry('/page-banners')
  },

  async getPageBanners({ placement = '', forceRevalidate = false } = {}) {
    const key = placement
      ? `/page-banners?placement=${encodeURIComponent(placement)}`
      : '/page-banners'
    return fetchWithKeyedCache(
      key,
      async () => {
        const payload = await publicGet(key)
        return payload.data || []
      },
      { forceRevalidate }
    )
  },

  getCachedCollectionsBanners() {
    return readCachedEntry('/collections-banners')
  },

  async getCollectionsBanners({ forceRevalidate = false } = {}) {
    return fetchWithKeyedCache(
      '/collections-banners',
      async () => {
        const payload = await publicGet('/collections-banners')
        return payload.data || []
      },
      { forceRevalidate }
    )
  },

  async getCategories({ forceRevalidate = false } = {}) {
    return fetchWithKeyedCache(
      '/categories',
      async () => {
        const payload = await publicGet('/categories')
        return payload.data || []
      },
      { forceRevalidate }
    )
  },

  getCachedProducts(opts = {}) {
    return readCachedEntry(buildProductsKey(opts))
  },

  async getProducts(opts = {}) {
    const {
      pageSize = 24,
      forceRevalidate = false,
      ...rest
    } = opts
    const key = buildProductsKey({ pageSize, ...rest })
    return fetchWithKeyedCache(
      key,
      async () => {
        const payload = await publicGet(key)
        const totalCount = payload.count ?? 0
        return {
          products: payload.data || [],
          totalCount,
          totalPages: Math.ceil(totalCount / pageSize) || 1,
          availableSizes: Array.isArray(payload.availableSizes) ? payload.availableSizes : [],
          isAccessoryCategory: Boolean(payload.isAccessoryCategory),
        }
      },
      { forceRevalidate }
    )
  },

  getCachedProductBySlug(slug) {
    if (!slug) return null
    return readCachedEntry(`/products/${encodeURIComponent(slug)}`)
  },

  async getProductBySlug(slug, { forceRevalidate = false } = {}) {
    const key = `/products/${encodeURIComponent(slug)}`
    return fetchWithKeyedCache(
      key,
      async () => {
        const payload = await publicGet(key)
        return {
          product: payload.data,
          relatedProducts: payload.relatedProducts || [],
          completeTheLook: payload.completeTheLook || [],
        }
      },
      { forceRevalidate }
    )
  },

  async submitEnquiry(
    { name, phone, message, piece_slug, source = 'callback_request', intent = null, website = '' },
    { signal } = {}
  ) {
    const res = await requestJson('/api/public/enquiries', {
      method: 'POST',
      signal,
      suppressUnauthorizedEvent: true,
      body: JSON.stringify({
        name,
        phone,
        message: message || null,
        piece_slug: piece_slug || null,
        source,
        intent: intent || null,
        website,
      }),
    })
    emitDataSync({ source: 'public', domain: '/enquiries' })
    return res
  },

  async getReviews({ page = 1, pageSize = 12, signal } = {}) {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
    })
    const payload = await publicGet(`/reviews?${params.toString()}`, { signal })
    const totalCount = payload.count ?? 0
    return {
      reviews: payload.data || [],
      totalCount,
      totalPages: Math.ceil(totalCount / pageSize) || 1,
      summary: payload.summary || { total_approved: 0, average_rating: null },
    }
  },

  async submitReview(
    { customer_name, rating, review_text, contact_info = null, website = '' },
    { signal } = {}
  ) {
    const res = await requestJson('/api/public/reviews', {
      method: 'POST',
      signal,
      suppressUnauthorizedEvent: true,
      body: JSON.stringify({
        customer_name,
        rating: Number(rating),
        review_text,
        contact_info: contact_info || null,
        website,
      }),
    })
    emitDataSync({ source: 'public', domain: '/reviews' })
    return res
  },

  async uploadPaymentScreenshot(file, { signal, onProgress } = {}) {
    if (!file) return null
    const mime = String(file.type || '').toLowerCase()
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
    if (!allowed.includes(mime) && !/\.(jpe?g|png|webp)$/i.test(file.name || '')) {
      throw new Error('Please upload a JPEG, PNG, or WebP payment screenshot.')
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new Error('Payment screenshot must be 10MB or smaller.')
    }

    const signPayload = await requestJson('/api/public/upload-proof/sign', {
      method: 'POST',
      signal,
      timeoutMs: UPLOAD_SIGN_TIMEOUT_MS,
      suppressUnauthorizedEvent: true,
      body: JSON.stringify({
        contentType: mime === 'image/jpg' ? 'image/jpeg' : mime || 'image/jpeg',
        size: file.size,
      }),
    })

    const signData = signPayload.data
    const ext = mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg'
    const fileName = `proof-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`

    const formData = new FormData()
    formData.append('file', file, fileName)
    formData.append('fileName', fileName)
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

    return {
      url: uploadPayload.url,
      fileId: uploadPayload.fileId || null,
    }
  },

  async createOnlineOrder(orderPayload, { signal } = {}) {
    const payload = await requestJson('/api/public/orders', {
      method: 'POST',
      signal,
      suppressUnauthorizedEvent: true,
      body: JSON.stringify(orderPayload),
    })
    clearPublicApiCache()
    emitDataSync({ source: 'public', domain: 'public_order' })
    return payload.data
  },
}

const recentlyViewedProducts = []
const MAX_RECENTLY_VIEWED = 8

export function recordRecentlyViewedProduct(product) {
  if (!product || !product.slug) return
  const idx = recentlyViewedProducts.findIndex((item) => item.slug === product.slug)
  if (idx !== -1) {
    recentlyViewedProducts.splice(idx, 1)
  }
  recentlyViewedProducts.unshift({
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category ?? null,
    category_slug: product.category_slug ?? null,
    available_for_rent: product.available_for_rent,
    available_for_sale: product.available_for_sale,
    listing_type: product.listing_type,
    modes: product.modes,
    is_sold_out: product.is_sold_out,
    stock_quantity: product.stock_quantity,
    available_sizes: product.available_sizes,
    size: product.size,
    cover_url: product.cover_url,
    photos: Array.isArray(product.photos) ? product.photos.slice(0, 2) : [],
    prices: product.prices ?? null,
    published_at: product.published_at ?? null,
  })
  if (recentlyViewedProducts.length > MAX_RECENTLY_VIEWED) {
    recentlyViewedProducts.length = MAX_RECENTLY_VIEWED
  }
}

export function getRecentlyViewedProducts(excludeSlug = '') {
  return recentlyViewedProducts.filter((item) => item.slug !== excludeSlug)
}

export function cleanWhatsAppDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`
  }
  return digits.length >= 10 ? digits : ''
}

export function buildWhatsAppHref(rawNumber, text = '') {
  const digits = cleanWhatsAppDigits(rawNumber)
  if (!digits) return ''
  const query = text ? `?text=${encodeURIComponent(text)}` : ''
  return `https://wa.me/${digits}${query}`
}

export function buildCallHref(rawPhone) {
  const trimmed = String(rawPhone || '').trim()
  if (!trimmed) return ''
  const sanitized = trimmed.replace(/[^\d+]/g, '')
  return sanitized.length >= 7 ? `tel:${sanitized}` : ''
}

export function isNewArrival(publishedAt, days = 14) {
  if (!publishedAt) return false
  const ts = new Date(publishedAt).getTime()
  if (Number.isNaN(ts)) return false
  return Date.now() - ts <= days * 24 * 60 * 60 * 1000
}

export function resolveHeroLink(slide) {
  if (!slide || slide.link_type === 'none') return null
  if (slide.link_type === 'new_arrivals') return '/new-arrivals'
  if (slide.link_type === 'category' && slide.link_value) {
    return `/collections/${encodeURIComponent(slide.link_value)}`
  }
  if (slide.link_type === 'piece' && slide.link_value) {
    return `/product/${encodeURIComponent(slide.link_value)}`
  }
  if (slide.link_type === 'url' && slide.link_value) {
    return slide.link_value
  }
  return null
}
