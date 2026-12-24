import {
  SHOP_CONFIG,
  SITE_ORIGIN,
  buildDefaultStoreDescription,
  formatPhoneDisplay,
} from '../config/shop'

export const BUSINESS_ENTITY_ID = `${SITE_ORIGIN}/#business`
export const WEBSITE_ENTITY_ID = `${SITE_ORIGIN}/#website`

function toAbsoluteUrl(value) {
  if (!value) return undefined
  if (value.startsWith('http://') || value.startsWith('https://')) return value
  return `${SITE_ORIGIN}${value.startsWith('/') ? value : `/${value}`}`
}

export function buildBusinessSchema(settings = null) {
  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const city = settings?.city || SHOP_CONFIG.city
  const phoneRaw = settings?.phone || SHOP_CONFIG.phone
  const telephone = formatPhoneDisplay(phoneRaw) || SHOP_CONFIG.phoneDisplay
  const instagramUrl = settings?.instagram_url || SHOP_CONFIG.instagramUrl
  const streetAddress = settings?.address || SHOP_CONFIG.addressParts.streetAddress
  const locality = SHOP_CONFIG.addressParts.addressLocality || (city && city !== 'Your City' ? city : '')
  const hasAddress = Boolean(
    streetAddress ||
      locality ||
      SHOP_CONFIG.addressParts.addressRegion ||
      SHOP_CONFIG.addressParts.postalCode
  )
  const areaServedList = Array.isArray(SHOP_CONFIG.serviceAreas)
    ? SHOP_CONFIG.serviceAreas.filter(Boolean).map((name) => ({ '@type': 'Place', name }))
    : []
  const openingHours = settings?.opening_hours || SHOP_CONFIG.openingHours

  const logoPath = SHOP_CONFIG.logos?.horizontal || SHOP_CONFIG.logos?.circle || ''
  return {
    '@context': 'https://schema.org',
    '@type': 'ClothingStore',
    '@id': BUSINESS_ENTITY_ID,
    name: shopName,
    description: settings?.about_text || buildDefaultStoreDescription(shopName, city),
    url: SITE_ORIGIN,
    ...(logoPath ? { logo: `${SITE_ORIGIN}${logoPath}` } : {}),
    image: `${SITE_ORIGIN}/og-share-image.png`,
    ...(telephone ? { telephone } : {}),
    ...(hasAddress
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(streetAddress ? { streetAddress } : {}),
            ...(locality ? { addressLocality: locality } : {}),
            ...(SHOP_CONFIG.addressParts.addressRegion
              ? { addressRegion: SHOP_CONFIG.addressParts.addressRegion }
              : {}),
            ...(SHOP_CONFIG.addressParts.postalCode
              ? { postalCode: SHOP_CONFIG.addressParts.postalCode }
              : {}),
            ...(SHOP_CONFIG.addressParts.addressCountry
              ? { addressCountry: SHOP_CONFIG.addressParts.addressCountry }
              : {}),
          },
        }
      : {}),
    ...(areaServedList.length > 0 ? { areaServed: areaServedList } : {}),
    ...(openingHours ? { openingHours } : {}),
    ...(instagramUrl ? { sameAs: [instagramUrl] } : {}),
  }
}

export function buildWebSiteSchema(settings = null) {
  const shopName = settings?.shop_name || SHOP_CONFIG.name
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': WEBSITE_ENTITY_ID,
    url: SITE_ORIGIN,
    name: shopName,
    inLanguage: 'en-IN',
    publisher: { '@id': BUSINESS_ENTITY_ID },
  }
}

export function buildBreadcrumbSchema(items = []) {
  const validItems = items.filter((item) => item && item.name && item.path)
  if (validItems.length === 0) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: validItems.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.path.startsWith('/') ? item.path : `/${item.path}`}`,
    })),
  }
}

export function buildProductSchema({
  product,
  images = [],
  shopName = SHOP_CONFIG.name,
  showPrices = false,
}) {
  if (!product) return null
  const productUrl = `${SITE_ORIGIN}/product/${encodeURIComponent(product.slug)}`
  const absImages = images.map(toAbsoluteUrl).filter(Boolean)

  // Only include Offer when public pricing is enabled and a valid numeric price > 0 is set.
  let offers
  if (showPrices && product.prices) {
    const salePrice = Number(product.prices.sale_price ?? product.sale_price ?? 0)
    const rentPrice = Number(product.prices.rent_price ?? product.rent_price ?? 0)
    const numericPrice = salePrice > 0 ? salePrice : rentPrice > 0 ? rentPrice : 0
    if (numericPrice > 0) {
      offers = {
        '@type': 'Offer',
        priceCurrency: 'INR',
        price: numericPrice,
        url: productUrl,
        availability: product.is_sold_out
          ? 'https://schema.org/OutOfStock'
          : 'https://schema.org/InStoreOnly',
      }
    }
  }

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description:
      product.public_description ||
      product.description ||
      `${product.name}${product.category ? ` — ${product.category}` : ''} at ${shopName}.`,
    url: productUrl,
    ...(product.category ? { category: product.category } : {}),
    ...(absImages.length > 0 ? { image: absImages } : {}),
    brand: {
      '@type': 'Brand',
      name: shopName,
    },
    ...(offers ? { offers } : {}),
  }
}
