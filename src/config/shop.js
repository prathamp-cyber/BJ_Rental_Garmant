import catalogueEntries from '../../config/catalogue.json' with { type: 'json' }

const rawSiteOrigin =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SITE_ORIGIN) ||
  (typeof process !== 'undefined' && (process.env?.SITE_ORIGIN || process.env?.VITE_SITE_ORIGIN)) ||
  'https://your-domain.example'

// Single source of truth for storefront identity and placeholder contact details.
// Configure live values in Admin > Website > Site Settings, or replace the demo placeholders below.
export const SITE_ORIGIN = String(rawSiteOrigin).replace(/\/+$/, '')

export const CATALOGUE_CATEGORIES = catalogueEntries

export const DEFAULT_TAGLINE = 'Wear Your Dream'

export function formatTaglineFromCatalogue() {
  return DEFAULT_TAGLINE
}

export function buildDefaultStoreDescription(
  shopName = SHOP_CONFIG.name,
  city = SHOP_CONFIG.city
) {
  const cleanCity = String(city || '').trim()
  const where = cleanCity ? ` in ${cleanCity}` : ''
  return `${shopName} — ${SHOP_CONFIG.tagline}. Curated Bridal Lehengas, Designer Cholis, Reception Gowns, and Indo-Western Sarees${where}, available to rent or buy.`
}

export function buildAddressMapsUrl(address) {
  const trimmed = String(address || '').trim()
  if (!trimmed) return ''
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`
}

export function formatPhoneE164(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.length === 10) return `+91${digits}`
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`
  return `+${digits}`
}

export function formatPhoneDisplay(rawPhone) {
  const e164 = formatPhoneE164(rawPhone)
  if (!e164) return ''
  if (e164.startsWith('+91') && e164.length === 13) {
    return `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`
  }
  return e164
}

export function extractInstagramHandle(urlOrHandle = '', fallback = '') {
  const raw = String(urlOrHandle || '').trim()
  if (!raw) return fallback
  if (raw.startsWith('@')) return raw
  try {
    const parsed = new URL(raw)
    const seg = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/')[0]
    return seg ? `@${seg}` : fallback
  } catch {
    return fallback
  }
}

export const SHOP_CONFIG = {
  name: 'BJ Rental',
  shortName: 'BJ Rental',
  skuPrefix: 'BJ-',
  tagline: DEFAULT_TAGLINE,
  shortDescription:
    'Wear Your Dream — curated bridal lehengas, embroidered cholis, reception gowns, and Indo-Western sarees at BJ Rental, available to rent or buy.',
  city: 'Couture District, Sample City',
  instagram: '@bjrental.demo',
  instagramUrl: 'https://instagram.com/bjrental.demo',
  // Clearly fake placeholder contact details for demo use; update with real showroom info before launch.
  phone: '+91 00000 00000',
  phoneDisplay: '+91 00000 00000',
  phoneE164: '+910000000000',
  whatsapp: '910000000000',
  email: 'hello@bjrental-demo.example',
  openingHours: 'Tue – Sun, 11:00 AM – 8:00 PM',
  address: '14 Heritage Arcade, Couture District, Sample City 000000',
  mapsUrl: 'https://maps.google.com/?q=BJ+Rental+Showroom+Demo',
  addressParts: {
    streetAddress: '14 Heritage Arcade, Couture District',
    addressLocality: 'Sample City',
    addressRegion: 'Demo State',
    postalCode: '000000',
    addressCountry: 'IN',
  },
  serviceAreas: ['Sample City'],
  gstin: '',
  logos: {
    horizontal: '/brand/logo-horizontal.svg',
    horizontalDark: '/brand/logo-horizontal-dark-bg.svg',
    circle: '/brand/logo-circle.svg',
    monogram: '/brand/monogram.svg',
    pdf: '/brand/logo-circle.png',
    og: '/og-share-image.png',
  },
}
