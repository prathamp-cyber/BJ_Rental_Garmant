import { SHOP_CONFIG } from './shop.js'

const shopName = SHOP_CONFIG.name
const city = SHOP_CONFIG.city
const phonePhrase = SHOP_CONFIG.phoneDisplay
  ? ` or call ${SHOP_CONFIG.phoneDisplay}`
  : ''

export const LOCAL_LANDING_PAGES = [
  {
    path: '/bridal-outfits',
    shortLabel: 'Bridal Couture',
    eyebrow: `${shopName} · Bridal Couture`,
    title: `Bridal Outfits & Couture — Rent or Buy | ${shopName}`,
    metaDescription: `Explore bridal lehengas, embroidered cholis, reception gowns, and Indo-Western sarees to rent or buy at ${shopName}.`,
    h1: `Bridal Couture & Wedding Wardrobe — ${shopName}`,
    heroImage: '/og-share-image.png',
    heroAlt: `Bridal outfits and wedding couture showcase at ${shopName}`,
    intro: `Your bridal wardrobe deserves craftsmanship that feels poised in person and photographs luminously under every light. At ${shopName}, brides and families can discover signature bridal lehengas, richly detailed cholis, flowing gowns, and contemporary Indo-Western sarees—available to rent or buy.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'Browse Bridal Collections',
    highlightsTitle: 'Thoughtful Couture for Every Wedding Ceremony',
    highlights: [
      {
        title: 'Curated Bridal, Engagement & Reception Edits',
        body: 'Explore distinct silhouettes tailored for sangeet, engagement ceremonies, pheras, and reception evenings without visiting multiple stores.',
      },
      {
        title: 'Flexible Rent or Buy Options',
        body: 'Rent statement couture cleanly for your celebration dates or purchase a cherished keepsake ensemble.',
      },
      {
        title: 'In-Person Boutique Fittings',
        body: `Visit the ${shopName} showroom to inspect fabric handfeel, zardozi and sequin work, colour palettes, and drape firsthand.`,
      },
    ],
    editorialNote: `${shopName} welcomes brides, families, and wedding guests for calm, attentive in-person trials.`,
    relatedLinks: [
      { label: 'Engagement Outfits', to: '/engagement-outfits' },
      { label: 'Reception Outfits', to: '/reception-outfits' },
      { label: 'Designer Cholis', to: '/cholis' },
      { label: 'Indo-Western Sarees', to: '/indo-western-sarees' },
    ],
    faqs: [
      {
        q: `Can I both rent and buy bridal wear at ${shopName}?`,
        a: 'Yes. Many bridal outfits, cholis, gowns, and Indo-Western sarees in our boutique are available both on rent and for purchase, subject to calendar availability.',
      },
      {
        q: `Where is ${shopName} located?`,
        a: `Our showroom is in ${city}. Submit a callback request on our Contact page${phonePhrase} to arrange a boutique visit.`,
      },
      {
        q: 'Can I try outfits in person before confirming my dates?',
        a: 'Yes, in-person showroom trials are available so you can experience embroidery, weight, flare, and colour tone before booking.',
      },
    ],
  },
  {
    path: '/engagement-outfits',
    shortLabel: 'Engagement Outfits',
    eyebrow: `${shopName} · Engagement Couture`,
    title: `Engagement Outfits — Gowns, Cholis & Indo-Western Sarees | ${shopName}`,
    metaDescription: `Discover refined engagement outfits at ${shopName}. Pastel gowns, sculpted Indo-Western sarees, and contemporary cholis to rent or buy.`,
    h1: 'Engagement Outfits Collection',
    heroImage: '/og-share-image.png',
    heroAlt: `Engagement gowns and couture silhouettes at ${shopName}`,
    intro: `Ring ceremonies blend daytime radiance with evening celebration. ${shopName} curates refined engagement silhouettes—soft champagne gowns, pastel embroidered cholis, and effortlessly draped Indo-Western sarees designed to move gracefully through every moment.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'Explore Engagement Wear',
    highlightsTitle: 'Sculpted Silhouettes for Your Ring Ceremony',
    highlights: [
      {
        title: 'Champagne, Cream & Romantic Pastels',
        body: 'Refined tones and antique metallic embroidery curated to stand out naturally in daylight and ballroom lighting.',
      },
      {
        title: 'Comfortable, Poised Movement',
        body: 'Balanced flare, breathable linings, and thoughtful sleeve or neckline options keep you effortless from ring exchange to celebration.',
      },
      {
        title: 'Rent or Buy Flexibility',
        body: `Reserve a curated rental option for your celebration dates or own your engagement silhouette through ${shopName}.`,
      },
    ],
    editorialNote: `Visit ${shopName} to compare gowns, cholis, and draped sarees side by side before locking your engagement look.`,
    relatedLinks: [
      { label: 'Bridal Couture', to: '/bridal-outfits' },
      { label: 'Reception Outfits', to: '/reception-outfits' },
      { label: 'Designer Gowns', to: '/designer-gowns' },
    ],
    faqs: [
      {
        q: 'Which silhouettes are most popular for engagements?',
        a: 'Champagne and pastel floor-length gowns, lightweight embroidered cholis, and pre-draped Indo-Western sarees are favourites for ring ceremonies.',
      },
      {
        q: `Are engagement outfits at ${shopName} available on rent?`,
        a: 'Yes, eligible pieces can be rented for your ceremony dates as well as purchased directly.',
      },
    ],
  },
  {
    path: '/reception-outfits',
    shortLabel: 'Reception Couture',
    eyebrow: `${shopName} · Reception Evening Edit`,
    title: `Reception Outfits & Evening Couture — Rent or Buy | ${shopName}`,
    metaDescription: `Rent or buy reception outfits at ${shopName}. Evening gowns, statement cholis, and draped Indo-Western sarees for wedding receptions.`,
    h1: 'Reception Couture & Evening Outfits',
    heroImage: '/og-share-image.png',
    heroAlt: `Evening reception outfits and couture gowns at ${shopName}`,
    intro: `Your wedding reception calls for poised sophistication under evening lighting. At ${shopName}, our reception edit brings together structured couture gowns, high-shimmer cholis, and architectural Indo-Western sarees tailored for effortless evening glamour.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'View Reception Collection',
    highlightsTitle: 'Evening Glamour Without Effort',
    highlights: [
      {
        title: 'Luminous Evening Embroidery',
        body: 'Handworked sequins, metallic threadwork, and subtle shimmer tones calibrated for evening reception lighting.',
      },
      {
        title: 'Gowns, Lehengas & Draped Sarees',
        body: 'Explore classic reception gowns alongside modern cape-draped sarees and fusion silhouettes.',
      },
      {
        title: 'Rent for Single-Evening Poise',
        body: 'Wear an unforgettable reception couture statement without needing long-term wardrobe storage afterwards.',
      },
    ],
    editorialNote:
      'Brides, families, and reception guests can explore understated elegance and statement reception silhouettes in one showroom visit.',
    relatedLinks: [
      { label: 'Designer Gowns', to: '/designer-gowns' },
      { label: 'Engagement Outfits', to: '/engagement-outfits' },
      { label: 'Contact Boutique', to: '/contact' },
    ],
    faqs: [
      {
        q: `What styles are featured in ${shopName}'s reception collection?`,
        a: 'Floor-length evening gowns, embellished reception lehengas and cholis, and contemporary Indo-Western sarees.',
      },
      {
        q: 'How can I check rental dates for a reception outfit?',
        a: `Share your event date via the Contact page${phonePhrase} or visit the showroom to check live calendar availability.`,
      },
    ],
  },
  {
    path: '/cholis',
    shortLabel: 'Designer Cholis',
    eyebrow: `${shopName} · Cholis & Lehengas`,
    title: `Designer Cholis & Lehenga Sets — Rent or Buy | ${shopName}`,
    metaDescription: `Explore bridal and festive cholis at ${shopName}. Hand-embroidered choli sets and lehengas curated to rent or buy.`,
    h1: 'Designer Cholis Collection',
    heroImage: '/og-share-image.png',
    heroAlt: `Designer cholis and handcrafted bridal lehengas at ${shopName}`,
    intro: `From sunlit sangeet mornings and garba nights to bridal rituals and family celebrations, a thoughtfully crafted choli anchors the timeless Indian wardrobe. ${shopName} presents bridal cholis and festive lehenga-choli sets with intricate embroidery and balanced silhouettes.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'Explore Cholis',
    highlightsTitle: 'Crafted Detail & Heritage Flare',
    highlights: [
      {
        title: 'Bridal & Bridal-Party Silhouettes',
        body: 'Richly embellished bridal cholis paired alongside lighter festive cholis for bridesmaids, sisters, and mothers.',
      },
      {
        title: 'Refined Blouse Cuts & Dupatta Styling',
        body: 'Complimenting blouse patterns, sheer organza dupattas, and crisp border finishes.',
      },
      {
        title: 'Options to Rent or Buy',
        body: 'Rent statement choli ensembles cleanly per ceremony or keep a cherished festive piece.',
      },
    ],
    editorialNote: `Explore choli sets in person at ${shopName} to experience drape weight and subtle colour undertones.`,
    relatedLinks: [
      { label: 'Bridal Couture', to: '/bridal-outfits' },
      { label: 'Indo-Western Sarees', to: '/indo-western-sarees' },
      { label: 'Contact Boutique', to: '/contact' },
    ],
    faqs: [
      {
        q: `Are both bridal cholis and lighter festive cholis available at ${shopName}?`,
        a: 'Yes. We curate heavyweight bridal cholis as well as lighter sangeet and festive ensembles for family and friends.',
      },
      {
        q: 'Can choli sets be rented?',
        a: 'Yes, rental-eligible cholis can be reserved for specific ceremony dates with showroom fitting.',
      },
    ],
  },
  {
    path: '/designer-gowns',
    shortLabel: 'Designer Gowns',
    eyebrow: `${shopName} · Couture Gowns`,
    title: `Designer Gowns — Engagement & Reception Wear | ${shopName}`,
    metaDescription: `Discover flowing designer gowns for engagement and reception ceremonies at ${shopName}. Available to rent or buy.`,
    h1: 'Designer Gowns',
    heroImage: '/og-share-image.png',
    heroAlt: `Designer evening and engagement gowns at ${shopName}`,
    intro: `Fluid movement, sculpted bodices, and effortless evening grace—designer gowns remain the signature choice for engagement nights, cocktail soirées, and wedding receptions. Explore our curated selection at ${shopName} to rent or buy.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'View Designer Gowns',
    highlightsTitle: 'Couture Gowns Built for Effortless Poise',
    highlights: [
      {
        title: 'Sculpted Bodices & Flowing Skirts',
        body: 'Fine pleating, structured corsetry, and layered tulles or satins engineered for poised silhouette and comfort.',
      },
      {
        title: 'Subtle Metallic & Tone-on-Tone Craft',
        body: 'Champagne golds, warm creams, deep wine, and classic evening tones elevated with delicate surface detail.',
      },
      {
        title: 'Available to Rent or Buy',
        body: 'Reserve a statement couture gown for one milestone evening or make a signature piece permanently yours.',
      },
    ],
    editorialNote: `Visit ${shopName} to try gown lengths with your footwear and finalise the ideal silhouette.`,
    relatedLinks: [
      { label: 'Reception Outfits', to: '/reception-outfits' },
      { label: 'Engagement Outfits', to: '/engagement-outfits' },
      { label: 'Indo-Western Sarees', to: '/indo-western-sarees' },
    ],
    faqs: [
      {
        q: 'Which ceremonies are designer gowns best suited for?',
        a: 'Designer gowns are especially popular for engagements, sangeet evenings, cocktail parties, and wedding receptions.',
      },
      {
        q: `Can I rent a designer gown from ${shopName}?`,
        a: 'Yes, rental-marked gowns can be booked in advance for your occasion dates.',
      },
    ],
  },
  {
    path: '/indo-western-sarees',
    shortLabel: 'Indo-Western Sarees',
    eyebrow: `${shopName} · Fusion Drapes`,
    title: `Indo-Western Sarees — Contemporary Bridal & Festive Drapes | ${shopName}`,
    metaDescription: `Find contemporary Indo-Western sarees, pre-draped sarees, and fusion silhouettes at ${shopName} — rent or buy.`,
    h1: 'Indo-Western Sarees',
    heroImage: '/og-share-image.png',
    heroAlt: `Contemporary Indo-Western sarees and pre-draped outfits at ${shopName}`,
    intro: `Merging the timeless fluidity of a saree with modern tailored comfort, Indo-Western sarees are a favourite across mehendi afternoons, sangeets, and receptions. ${shopName} showcases belted drapes, cape silhouettes, and contemporary blouse pairings to rent or buy.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'View Indo-Western Sarees',
    highlightsTitle: 'Modern Drapes With Zero Effort',
    highlights: [
      {
        title: 'Pre-Draped & Cape Silhouettes',
        body: 'Sculpted pleats and structured trails that stay put gracefully through dancing, greeting guests, and long ceremonies.',
      },
      {
        title: 'Contemporary Blouse Tailoring',
        body: 'Embellished bustiers, embroidered jackets, and statement collars that refresh classic saree dressing.',
      },
      {
        title: 'Rent or Buy Flexibility',
        body: 'Select from ready-to-wear fusion sarees whether shopping for your trousseau or renting for a single event.',
      },
    ],
    editorialNote: `Explore drape variations and tailored blouse fits in person at ${shopName}.`,
    relatedLinks: [
      { label: 'Designer Gowns', to: '/designer-gowns' },
      { label: 'Reception Outfits', to: '/reception-outfits' },
      { label: 'Contact Boutique', to: '/contact' },
    ],
    faqs: [
      {
        q: 'What makes an Indo-Western saree easier to wear?',
        a: 'Pre-stitched pleats, contoured drapes, or attached belts and capes provide the elegance of a traditional saree with modern ease of movement.',
      },
      {
        q: `Does ${shopName} offer Indo-Western sarees on rent?`,
        a: 'Yes, rental-eligible Indo-Western sarees can be reserved for your upcoming celebration dates.',
      },
    ],
  },
  {
    path: '/wedding-wear-boutique',
    shortLabel: 'Showroom Trials',
    eyebrow: `${shopName} · Wear Your Dream`,
    title: `Bridal & Occasion Wear Showroom — Rent or Buy | ${shopName}`,
    metaDescription: `Visit ${shopName} for Bridal, Engagement, Reception outfits, Cholis, Gowns, and Indo-Western Sarees available to rent or buy.`,
    h1: `Bridal & Occasion Couture Showroom — ${shopName}`,
    heroImage: '/og-share-image.png',
    heroAlt: `Bridal, engagement, and reception couture boutique at ${shopName}`,
    intro: `${shopName} brings together curated bridal couture, engagement outfits, reception gowns, designer cholis, and Indo-Western sarees under one boutique roof—with seamless options to rent or buy.`,
    queryParams: { featured: 'ALL', mode: 'ALL', category: 'ALL' },
    collectionHref: '/collections',
    collectionLabel: 'Shop All Collections',
    highlightsTitle: `Why Visit ${shopName}`,
    highlights: [
      {
        title: 'Complete Celebration Wardrobe',
        body: 'Assemble bridal, engagement, sangeet, and reception looks cohesively across one boutique visit.',
      },
      {
        title: 'Transparent Rent or Buy Choices',
        body: 'Flexible options across couture pieces so brides and guests can mix rentals and purchases across multiple functions.',
      },
      {
        title: 'Dedicated Showroom Trials',
        body: 'Inspect craftsmanship, fabric drape, and fitting details directly with personal assistance.',
      },
    ],
    editorialNote:
      'Visit ahead of peak wedding dates so you have the widest selection of silhouettes and date availability.',
    relatedLinks: [
      { label: 'Bridal Couture', to: '/bridal-outfits' },
      { label: 'Engagement Outfits', to: '/engagement-outfits' },
      { label: 'Reception Outfits', to: '/reception-outfits' },
      { label: 'Designer Cholis', to: '/cholis' },
    ],
    faqs: [
      {
        q: `What collections are available at ${shopName}?`,
        a: 'Bridal outfits, engagement wear, reception outfits, designer cholis, evening gowns, and Indo-Western sarees—available to rent or buy.',
      },
      {
        q: 'Can families mix renting and buying across ceremonies?',
        a: 'Yes. Many brides and guests buy a keepsake piece for one ritual while renting statement silhouettes for engagement or reception events.',
      },
      {
        q: 'How can I book a showroom visit?',
        a: `Submit an enquiry on our Contact page${phonePhrase} or reach out via Instagram (${SHOP_CONFIG.instagram}).`,
      },
    ],
  },
]

export const LOCAL_LANDING_MAP = Object.fromEntries(
  LOCAL_LANDING_PAGES.map((page) => [page.path, page])
)
