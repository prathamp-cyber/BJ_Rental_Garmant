import fs from 'node:fs'
import path from 'node:path'
import { SITE_ORIGIN, SHOP_CONFIG } from '../src/config/shop.js'
import { LOCAL_LANDING_PAGES } from '../src/config/localLandingPages.js'

const DIST_DIR = path.resolve(process.cwd(), 'dist')
const BASE_HTML_PATH = path.join(DIST_DIR, 'index.html')

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildBusinessJsonLd() {
  const streetAddress = SHOP_CONFIG.addressParts?.streetAddress || SHOP_CONFIG.address || ''
  const city =
    SHOP_CONFIG.addressParts?.addressLocality ||
    (SHOP_CONFIG.city && SHOP_CONFIG.city !== 'Your City' ? SHOP_CONFIG.city : '')
  const hasAddress = Boolean(
    streetAddress ||
      city ||
      SHOP_CONFIG.addressParts?.addressRegion ||
      SHOP_CONFIG.addressParts?.postalCode
  )
  const areaServed = Array.isArray(SHOP_CONFIG.serviceAreas)
    ? SHOP_CONFIG.serviceAreas.filter(Boolean).map((name) => ({ '@type': 'Place', name }))
    : []

  const logoPath = SHOP_CONFIG.logos?.horizontal || SHOP_CONFIG.logos?.circle || ''
  return {
    '@context': 'https://schema.org',
    '@type': 'ClothingStore',
    '@id': `${SITE_ORIGIN}/#business`,
    name: SHOP_CONFIG.name,
    description: SHOP_CONFIG.shortDescription,
    url: SITE_ORIGIN,
    ...(logoPath ? { logo: `${SITE_ORIGIN}${logoPath}` } : {}),
    image: `${SITE_ORIGIN}/og-share-image.png`,
    ...(SHOP_CONFIG.phoneDisplay ? { telephone: SHOP_CONFIG.phoneDisplay } : {}),
    ...(hasAddress
      ? {
          address: {
            '@type': 'PostalAddress',
            ...(streetAddress ? { streetAddress } : {}),
            ...(city ? { addressLocality: city } : {}),
            ...(SHOP_CONFIG.addressParts?.addressRegion
              ? { addressRegion: SHOP_CONFIG.addressParts.addressRegion }
              : {}),
            ...(SHOP_CONFIG.addressParts?.postalCode
              ? { postalCode: SHOP_CONFIG.addressParts.postalCode }
              : {}),
            ...(SHOP_CONFIG.addressParts?.addressCountry
              ? { addressCountry: SHOP_CONFIG.addressParts.addressCountry }
              : {}),
          },
        }
      : {}),
    ...(areaServed.length > 0 ? { areaServed } : {}),
    ...(SHOP_CONFIG.instagramUrl ? { sameAs: [SHOP_CONFIG.instagramUrl] } : {}),
  }
}

function buildBreadcrumbJsonLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: `${SITE_ORIGIN}${item.path}`,
    })),
  }
}

const cityText = SHOP_CONFIG.city || ''
const placeSuffix = cityText ? ` in ${cityText}` : ''
const footerMeta = [SHOP_CONFIG.name, SHOP_CONFIG.address, SHOP_CONFIG.phoneDisplay]
  .filter(Boolean)
  .join(' — ')

const STATIC_ROUTES = [
  {
    path: '/',
    title: `${SHOP_CONFIG.name} | ${SHOP_CONFIG.tagline}${placeSuffix}`,
    description: `Explore Bridal, Engagement, and Reception outfits including designer Cholis, Gowns, and Indo-Western Sarees at ${SHOP_CONFIG.name}${placeSuffix}. Available to buy or rent.`,
    h1: `${SHOP_CONFIG.tagline} — Bridal, Engagement & Reception Couture${placeSuffix}`,
    body: [SHOP_CONFIG.shortDescription, SHOP_CONFIG.address].filter(Boolean).join(' '),
    image: '/og-share-image.png',
    breadcrumbs: [{ name: 'Home', path: '/' }],
  },
  {
    path: '/collections',
    title: `All Collections — Bridal, Cholis, Gowns & Indo-Western Sarees | ${SHOP_CONFIG.name}`,
    description: `Browse Bridal, Engagement, and Reception outfits including Cholis, Gowns, and Indo-Western Sarees at ${SHOP_CONFIG.name} in ${SHOP_CONFIG.city}.`,
    h1: 'All Collections',
    body: `Browse bridal couture, engagement outfits, reception gowns, designer cholis, and Indo-Western sarees available to buy or rent at ${SHOP_CONFIG.name}.`,
    image: '/og-share-image.png',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Collections', path: '/collections' },
    ],
  },
  {
    path: '/new-arrivals',
    title: `Just Arrived — New Bridal, Engagement & Reception Couture | ${SHOP_CONFIG.name}`,
    description: `Discover the latest additions to our collection — freshly curated Bridal, Engagement, and Reception outfits, Cholis, Gowns, and Indo-Western Sarees at ${SHOP_CONFIG.name}.`,
    h1: 'JUST ARRIVED',
    body: `Discover the latest additions to our collection — newly arrived bridal couture, cholis, gowns, and Indo-Western sarees at ${SHOP_CONFIG.name}.`,
    image: '/og-share-image.png',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'New Arrivals', path: '/new-arrivals' },
    ],
  },
  {
    path: '/about',
    title: `About ${SHOP_CONFIG.name} | Bridal & Occasion Couture Boutique`,
    description: `Learn about ${SHOP_CONFIG.name}${placeSuffix} — Bridal, Engagement, and Reception outfits, Cholis, Gowns, and Indo-Western Sarees available to buy or rent.`,
    h1: 'Elegance for Every Occasion',
    body: `${SHOP_CONFIG.name} in ${SHOP_CONFIG.city} offers bridal couture, engagement outfits, reception gowns, cholis, and Indo-Western sarees to buy or rent.`,
    image: '/og-share-image.png',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'About Us', path: '/about' },
    ],
  },
  {
    path: '/reviews',
    title: `Customer Reviews | ${SHOP_CONFIG.name}`,
    description: `Read verified customer reviews and share your showroom experience with ${SHOP_CONFIG.name}.`,
    h1: 'Words from Our Customers',
    body: `Honest reflections from brides, families, and guests who visited ${SHOP_CONFIG.name} in ${SHOP_CONFIG.city}.`,
    image: '/og-share-image.png',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Customer Reviews', path: '/reviews' },
    ],
  },
  {
    path: '/contact',
    title: `Contact & Showroom Visit | ${SHOP_CONFIG.name}`,
    description: `Visit ${SHOP_CONFIG.name} in ${SHOP_CONFIG.city} for Bridal, Engagement, and Reception outfits, Cholis, Gowns, and Indo-Western Sarees to buy or rent.`,
    h1: `Contact ${SHOP_CONFIG.name}`,
    body: [SHOP_CONFIG.address, SHOP_CONFIG.phoneDisplay ? `Phone: ${SHOP_CONFIG.phoneDisplay}` : '']
      .filter(Boolean)
      .join(' ') || `Contact ${SHOP_CONFIG.name} for showroom appointments and enquiries.`,
    image: '/og-share-image.png',
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: 'Contact', path: '/contact' },
    ],
  },
  ...LOCAL_LANDING_PAGES.map((p) => ({
    path: p.path,
    title: p.title,
    description: p.metaDescription,
    h1: p.h1,
    body: `${p.intro} ${p.editorialNote}`,
    image: p.heroImage,
    breadcrumbs: [
      { name: 'Home', path: '/' },
      { name: p.shortLabel, path: p.path },
    ],
  })),
]

function injectRouteSeo(baseHtml, route) {
  const canonicalUrl = `${SITE_ORIGIN}${route.path}`
  const imageUrl = route.image.startsWith('http')
    ? route.image
    : `${SITE_ORIGIN}${route.image}`
  const schemas = [buildBusinessJsonLd(), buildBreadcrumbJsonLd(route.breadcrumbs)]

  let html = baseHtml
  html = html.replace(/<title[^>]*>[\s\S]*?<\/title>/i, `<title data-rh="true">${escapeHtml(route.title)}</title>`)
  html = html.replace(
    /<link[^>]*rel="canonical"[^>]*\/?>/i,
    `<link data-rh="true" rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  )
  html = html.replace(
    /<meta[^>]*name="description"[^>]*\/?>/i,
    `<meta data-rh="true" name="description" content="${escapeHtml(route.description)}" />`
  )
  html = html.replace(
    /<meta[^>]*property="og:title"[^>]*\/?>/i,
    `<meta data-rh="true" property="og:title" content="${escapeHtml(route.title)}" />`
  )
  html = html.replace(
    /<meta[^>]*property="og:description"[^>]*\/?>/i,
    `<meta data-rh="true" property="og:description" content="${escapeHtml(route.description)}" />`
  )
  html = html.replace(
    /<meta[^>]*property="og:url"[^>]*\/?>/i,
    `<meta data-rh="true" property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  )
  html = html.replace(
    /<meta[^>]*property="og:image"[^>]*\/?>/i,
    `<meta data-rh="true" property="og:image" content="${escapeHtml(imageUrl)}" />`
  )
  html = html.replace(
    /<meta[^>]*name="twitter:title"[^>]*\/?>/i,
    `<meta data-rh="true" name="twitter:title" content="${escapeHtml(route.title)}" />`
  )
  html = html.replace(
    /<meta[^>]*name="twitter:description"[^>]*\/?>/i,
    `<meta data-rh="true" name="twitter:description" content="${escapeHtml(route.description)}" />`
  )
  html = html.replace(
    /<meta[^>]*name="twitter:image"[^>]*\/?>/i,
    `<meta data-rh="true" name="twitter:image" content="${escapeHtml(imageUrl)}" />`
  )

  const jsonLdScripts = schemas
    .map((s) => `    <script data-rh="true" type="application/ld+json">${JSON.stringify(s)}</script>`)
    .join('\n')
  html = html.replace('</head>', `${jsonLdScripts}\n  </head>`)

  // Pre-hydration semantic snapshot inside #root (replaced by ReactDOM on mount)
  const navLinksHtml = STATIC_ROUTES.filter((r) => r.path !== route.path)
    .map((r) => `<a href="${escapeHtml(r.path)}">${escapeHtml(r.h1)}</a>`)
    .join(' · ')
  const fallbackRootHtml = `<div id="root"><main style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden"><h1>${escapeHtml(
    route.h1
  )}</h1><p>${escapeHtml(route.body)}</p><p>${escapeHtml(footerMeta)}</p><nav>${navLinksHtml}</nav></main></div>`
  html = html.replace('<div id="root"></div>', fallbackRootHtml)

  return html
}

if (!fs.existsSync(BASE_HTML_PATH)) {
  console.error('dist/index.html not found; run vite build first.')
  process.exit(1)
}

const baseHtml = fs.readFileSync(BASE_HTML_PATH, 'utf8')
let writtenCount = 0

for (const route of STATIC_ROUTES) {
  const rendered = injectRouteSeo(baseHtml, route)
  if (route.path === '/') {
    fs.writeFileSync(BASE_HTML_PATH, rendered, 'utf8')
  } else {
    const cleanRel = route.path.replace(/^\/+/, '')
    const targetDir = path.join(DIST_DIR, cleanRel)
    fs.mkdirSync(targetDir, { recursive: true })
    fs.writeFileSync(path.join(targetDir, 'index.html'), rendered, 'utf8')
  }
  writtenCount += 1
}

console.log(`Prerendered SEO HTML for ${writtenCount} routes in dist/.`)
