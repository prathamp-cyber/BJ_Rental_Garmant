/**
 * Centralized mock storefront content for BJ Rental.
 * Shown automatically when the database has no published data or is disconnected.
 * Live records from Neon PostgreSQL always take priority whenever present.
 */

export const MOCK_HERO = {
  eyebrow: 'BJ RENTAL · BRIDAL & OCCASION COUTURE',
  headline: 'Wear Your Dream',
  subline:
    'Handcrafted bridal lehengas, embroidered cholis, reception gowns, and Indo-Western sarees — curated to rent or buy.',
  primaryCtaLabel: 'Explore Collection',
  primaryCtaTo: '/collections',
  secondaryCtaLabel: 'Enquire on WhatsApp',
  highlights: [
    'Bridal Lehengas',
    'Designer Cholis',
    'Reception Gowns',
    'Indo-Western Sarees',
  ],
}

export const MOCK_CATEGORIES = [
  {
    id: 'mock-cat-bridal-lehengas',
    name: 'Bridal Lehengas',
    slug: 'bridal-lehengas',
    subtitle: 'Hand-embellished wedding ensembles',
    sort_order: 1,
    product_count: 2,
    cover_url: null,
  },
  {
    id: 'mock-cat-designer-cholis',
    name: 'Designer Cholis',
    slug: 'designer-cholis',
    subtitle: 'Sangeet, mehendi & festive sets',
    sort_order: 2,
    product_count: 1,
    cover_url: null,
  },
  {
    id: 'mock-cat-reception-gowns',
    name: 'Reception Gowns',
    slug: 'reception-gowns',
    subtitle: 'Evening silhouettes & sculpted flare',
    sort_order: 3,
    product_count: 1,
    cover_url: null,
  },
  {
    id: 'mock-cat-indo-western-sarees',
    name: 'Indo-Western Sarees',
    slug: 'indo-western-sarees',
    subtitle: 'Pre-draped fusion sarees & capes',
    sort_order: 4,
    product_count: 2,
    cover_url: null,
  },
  {
    id: 'mock-cat-engagement-outfits',
    name: 'Engagement Outfits',
    slug: 'engagement-outfits',
    subtitle: 'Ring ceremony & cocktail edits',
    sort_order: 5,
    product_count: 1,
    cover_url: null,
  },
  {
    id: 'mock-cat-festive-ensembles',
    name: 'Festive Ensembles',
    slug: 'festive-ensembles',
    subtitle: 'Silk, velvet & artisanal border work',
    sort_order: 6,
    product_count: 1,
    cover_url: null,
  },
]

const nowMs = Date.now()
const daysAgoIso = (days) => new Date(nowMs - days * 86_400_000).toISOString()

// 8 sample bridal & occasion items with Rent / Buy tags and no real prices
export const MOCK_PRODUCTS = [
  {
    id: 'mock-piece-1',
    sku: 'BJ-101',
    slug: 'crimson-zardozi-bridal-lehenga',
    name: 'Crimson Zardozi Bridal Lehenga',
    category: 'Bridal Lehengas',
    category_slug: 'bridal-lehengas',
    available_for_rent: true,
    available_for_sale: true,
    listing_type: 'both',
    modes: ['rent', 'buy'],
    size: 'M',
    available_sizes: ['S', 'M', 'L'],
    size_options: [
      { size: 'S', available: true },
      { size: 'M', available: true },
      { size: 'L', available: true },
    ],
    color: 'Deep Wine & Antique Gold',
    description:
      'Richly embroidered crimson-wine bridal lehenga paired with a sculpted raw silk choli and double-bordered sheer net dupatta for wedding pheras.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: true,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(1),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-2',
    sku: 'BJ-102',
    slug: 'champagne-sequined-reception-gown',
    name: 'Champagne Sequined Reception Gown',
    category: 'Reception Gowns',
    category_slug: 'reception-gowns',
    available_for_rent: true,
    available_for_sale: true,
    listing_type: 'both',
    modes: ['rent', 'buy'],
    size: 'M',
    available_sizes: ['S', 'M', 'L', 'XL'],
    size_options: [
      { size: 'S', available: true },
      { size: 'M', available: true },
      { size: 'L', available: true },
      { size: 'XL', available: true },
    ],
    color: 'Champagne Gold',
    description:
      'Floor-sweeping evening reception gown featuring hand-sewn tone-on-tone sequins, a structured bodice, and fluid satin-organza layering.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: true,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(2),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-3',
    sku: 'BJ-103',
    slug: 'ivory-antique-gold-mirror-choli',
    name: 'Ivory & Antique Gold Mirror Choli',
    category: 'Designer Cholis',
    category_slug: 'designer-cholis',
    available_for_rent: true,
    available_for_sale: false,
    listing_type: 'rent',
    modes: ['rent'],
    size: 'M',
    available_sizes: ['S', 'M', 'L'],
    size_options: [
      { size: 'S', available: true },
      { size: 'M', available: true },
      { size: 'L', available: true },
    ],
    color: 'Warm Cream & Antique Gold',
    description:
      'Hand-worked mirror and zari choli set curated for sunlit mehendi mornings and spirited sangeet celebrations.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: true,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(3),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-4',
    sku: 'BJ-104',
    slug: 'wine-velvet-pre-draped-indo-western-saree',
    name: 'Wine Velvet Pre-Draped Saree',
    category: 'Indo-Western Sarees',
    category_slug: 'indo-western-sarees',
    available_for_rent: true,
    available_for_sale: true,
    listing_type: 'both',
    modes: ['rent', 'buy'],
    size: 'Free Size',
    available_sizes: ['Free Size'],
    size_options: [{ size: 'Free Size', available: true }],
    color: 'Wine & Burnished Gold',
    description:
      'Effortless pre-pleated Indo-Western saree crafted in wine silk blend with an embellished waist belt and embroidered blouse.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: true,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(4),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-5',
    sku: 'BJ-105',
    slug: 'blush-silk-engagement-couture-gown',
    name: 'Blush Silk Engagement Couture Gown',
    category: 'Engagement Outfits',
    category_slug: 'engagement-outfits',
    available_for_rent: true,
    available_for_sale: false,
    listing_type: 'rent',
    modes: ['rent'],
    size: 'S',
    available_sizes: ['XS', 'S', 'M', 'L'],
    size_options: [
      { size: 'XS', available: true },
      { size: 'S', available: true },
      { size: 'M', available: true },
      { size: 'L', available: true },
    ],
    color: 'Blush Cream & Champagne',
    description:
      'Soft flared silhouette designed for ring ceremonies, balancing delicate threadwork with graceful movement.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: false,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(5),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-6',
    sku: 'BJ-106',
    slug: 'royal-maroon-gotapatti-bridal-lehenga',
    name: 'Royal Wine Gotapatti Bridal Lehenga',
    category: 'Bridal Lehengas',
    category_slug: 'bridal-lehengas',
    available_for_rent: true,
    available_for_sale: false,
    listing_type: 'rent',
    modes: ['rent'],
    size: 'M',
    available_sizes: ['M', 'L', 'XL'],
    size_options: [
      { size: 'M', available: true },
      { size: 'L', available: true },
      { size: 'XL', available: true },
    ],
    color: 'Wine Maroon & Heritage Gold',
    description:
      'Intricate gotapatti panels framed across a full-circle bridal ghagra with scalloped border detailing.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: false,
    is_sold_out: false,
    stock_quantity: 1,
    published_at: daysAgoIso(6),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-7',
    sku: 'BJ-107',
    slug: 'burnished-gold-sculpted-saree-drape',
    name: 'Burnished Gold Sculpted Saree Drape',
    category: 'Indo-Western Sarees',
    category_slug: 'indo-western-sarees',
    available_for_rent: false,
    available_for_sale: true,
    listing_type: 'sale',
    modes: ['buy'],
    size: 'Free Size',
    available_sizes: ['Free Size'],
    size_options: [{ size: 'Free Size', available: true }],
    color: 'Antique Gold',
    description:
      'Tissue silk fusion saree finished with an architectural pallu pleat and hand-beaded bustier.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: false,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(7),
    is_mock_demo: true,
  },
  {
    id: 'mock-piece-8',
    sku: 'BJ-108',
    slug: 'champagne-organza-festive-choli-set',
    name: 'Champagne Organza Festive Choli Set',
    category: 'Festive Ensembles',
    category_slug: 'festive-ensembles',
    available_for_rent: true,
    available_for_sale: true,
    listing_type: 'both',
    modes: ['rent', 'buy'],
    size: 'M',
    available_sizes: ['S', 'M', 'L'],
    size_options: [
      { size: 'S', available: true },
      { size: 'M', available: true },
      { size: 'L', available: true },
    ],
    color: 'Ivory Cream & Gold',
    description:
      'Lightweight organza choli ensemble featuring metallic resham borders and an easy, breathable drape for daytime functions.',
    cover_url: null,
    photos: [],
    prices: null,
    is_featured: true,
    is_sold_out: false,
    stock_quantity: 2,
    published_at: daysAgoIso(8),
    is_mock_demo: true,
  },
]

export const HOW_RENTING_STEPS = [
  {
    step: '01',
    title: 'Choose',
    description:
      'Browse bridal lehengas, cholis, gowns, and Indo-Western sarees online or during an in-person showroom visit.',
  },
  {
    step: '02',
    title: 'Book Dates',
    description:
      'Reserve your preferred outfit for your ceremony dates early with clear rental terms and refundable deposit details.',
  },
  {
    step: '03',
    title: 'Pick Up',
    description:
      'Collect your freshly steam-pressed outfit ahead of your celebration, checked and fitted to wear.',
  },
  {
    step: '04',
    title: 'Return',
    description:
      'Simply drop the outfit back after the event — routine dry cleaning and finishing are handled by our team.',
  },
]

export const WHY_BJ_RENTAL = [
  {
    key: 'curation',
    title: 'Curated Wedding Wardrobe',
    description:
      'Distinct silhouettes selected separately for pheras, engagement evenings, sangeet nights, and reception celebrations.',
  },
  {
    key: 'care',
    title: 'Steam-Pressed & Inspected',
    description:
      'Every rental garment undergoes careful garment inspection, spot care, and hygienic steaming prior to handover.',
  },
  {
    key: 'fittings',
    title: 'Calm Showroom Trials',
    description:
      'Experience fabric drape, embroidery weight, and colour tone in person with one-on-one styling assistance.',
  },
  {
    key: 'flexibility',
    title: 'Flexible Rent or Buy Options',
    description:
      'Reserve a statement outfit cleanly for your event dates or purchase select designs permanently for your trousseau.',
  },
]

export function getMockProducts({
  category = 'ALL',
  mode = 'ALL',
  featured = 'ALL',
  search = '',
  sizes = '',
  sort = 'featured',
} = {}) {
  let list = [...MOCK_PRODUCTS]

  if (category && category !== 'ALL') {
    const cleanCat = String(category).trim().toLowerCase()
    list = list.filter((p) => p.category_slug === cleanCat)
  }

  const cleanMode = String(mode || 'ALL').trim().toLowerCase()
  if (cleanMode === 'rent') {
    list = list.filter((p) => p.available_for_rent)
  } else if (cleanMode === 'buy') {
    list = list.filter((p) => p.available_for_sale)
  }

  if (featured === 'true') {
    list = list.filter((p) => p.is_featured)
  }

  const q = String(search || '').trim().toLowerCase()
  if (q) {
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q)
    )
  }

  const cleanSizes = String(sizes || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
  if (cleanSizes.length > 0) {
    list = list.filter((p) =>
      (p.available_sizes || []).some((sz) => cleanSizes.includes(sz.toLowerCase()))
    )
  }

  if (sort === 'name_asc') {
    list.sort((a, b) => a.name.localeCompare(b.name))
  } else if (sort === 'newest') {
    list.sort((a, b) => new Date(b.published_at) - new Date(a.published_at))
  }

  return list
}

export function getMockProductBySlug(slug) {
  const cleanSlug = String(slug || '').trim().toLowerCase()
  const product = MOCK_PRODUCTS.find((p) => p.slug.toLowerCase() === cleanSlug) || null
  if (!product) return null

  const relatedProducts = MOCK_PRODUCTS.filter((p) => p.slug !== product.slug).slice(0, 4)
  return {
    product,
    relatedProducts,
    completeTheLook: [],
  }
}
