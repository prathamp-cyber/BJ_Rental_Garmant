import React, { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Repeat,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserCheck,
} from 'lucide-react'
import {
  publicApi,
  buildWhatsAppHref,
  buildCallHref,
  subscribeVisibilityRevalidate,
} from '../../lib/publicApi'
import { SHOP_CONFIG, buildAddressMapsUrl, formatPhoneDisplay } from '../../config/shop'
import {
  HOW_RENTING_STEPS,
  MOCK_CATEGORIES,
  MOCK_PRODUCTS,
  WHY_BJ_RENTAL,
} from '../../config/mockShowcase'
import { resolveCategoryCoverUrl, resolveCategoryObjectPosition } from '../../lib/categoryImages'
import { buildBusinessSchema, buildWebSiteSchema } from '../../lib/schema'
import { trackDirectionsClick, trackModeSelection, trackPhoneClick, trackWhatsAppClick } from '../../lib/analytics'
import HeroCarousel from '../../components/public/HeroCarousel'
import ModeSwitch from '../../components/public/ModeSwitch'
import CategoryTileIcon from '../../components/public/CategoryTileIcon'
import OptimizedImage from '../../components/public/OptimizedImage'
import PublicProductCard from '../../components/public/PublicProductCard'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import PublicSeo from '../../components/public/PublicSeo'
import Reveal from '../../components/public/Reveal'
import SectionErrorBoundary from '../../components/ui/SectionErrorBoundary'
import { signalHomeDataReady } from '../../lib/splashController'

const WHY_ICONS = {
  curation: Sparkles,
  care: ShieldCheck,
  fittings: UserCheck,
  flexibility: Repeat,
}

const STEP_ICONS = [Sparkles, CalendarCheck, ShoppingBag, RotateCcw]

/**
 * Isolated Rent / Buy showcase section with smooth animated tab switching.
 */
const RentOrBuySection = memo(function RentOrBuySection({
  products = [],
  showPrices = false,
}) {
  const [activeMode, setActiveMode] = useState('rent')

  const filteredProducts = useMemo(() => {
    const matches = products.filter((p) =>
      activeMode === 'rent' ? Boolean(p.available_for_rent) : Boolean(p.available_for_sale)
    )
    return (matches.length > 0 ? matches : products).slice(0, 4)
  }, [products, activeMode])

  if (products.length === 0) return null

  return (
    <SectionErrorBoundary name="rent-or-buy" title="Rent or Buy">
      <section
        id="rent-or-buy"
        aria-labelledby="rent-or-buy-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8"
      >
        <div className="bg-surface border border-sand rounded-2xl p-5 sm:p-8 lg:p-10 shadow-xs space-y-6 sm:space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 border-b border-sand pb-6">
            <div className="space-y-2 max-w-xl">
              <p className="text-[11px] font-brand font-bold uppercase tracking-[0.22em] text-gold-dark">
                Two Ways To Celebrate
              </p>
              <h2
                id="rent-or-buy-heading"
                className="font-display text-3xl sm:text-4xl font-bold text-ink"
              >
                Rent or Buy
              </h2>
              <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                {activeMode === 'rent'
                  ? 'Rent exquisite bridal and occasion pieces cleanly for your celebration dates — freshly steamed and trial-fitted.'
                  : 'Purchase select signature silhouettes permanently to keep as part of your family wedding wardrobe.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <ModeSwitch
                value={activeMode}
                onChange={(mode) => {
                  setActiveMode(mode)
                  trackModeSelection(mode, 'home_rent_or_buy')
                }}
                size="lg"
                label="Switch between Rent and Buy collection preview"
              />
            </div>
          </div>

          <div
            key={activeMode}
            className="collections-grid-enter grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-6"
          >
            {filteredProducts.map((product, idx) => (
              <PublicProductCard
                key={`${activeMode}-${product.id}`}
                product={product}
                activeMode={activeMode}
                showPrices={showPrices}
                staggerIndex={idx}
              />
            ))}
          </div>

          <div className="flex justify-center sm:justify-end pt-1">
            <Link
              to={`/collections?mode=${activeMode}`}
              className="cta-arrow-group btn-interactive inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full bg-maroon hover:bg-maroon-hover text-ivory text-sm font-semibold shadow-xs w-full sm:w-auto"
            >
              <span>
                {activeMode === 'rent' ? 'Explore Rent Collection' : 'Explore Buy Collection'}
              </span>
              <ArrowRight className="w-4 h-4 cta-arrow" />
            </Link>
          </div>
        </div>
      </section>
    </SectionErrorBoundary>
  )
})

export default function HomePage() {
  const [homeData, setHomeData] = useState(() => publicApi.getCachedHome()?.data ?? null)
  const [loading, setLoading] = useState(() => !publicApi.getCachedHome())

  const fetchHome = useCallback(async ({ forceRevalidate = false } = {}) => {
    const cached = publicApi.getCachedHome()
    if (cached && !forceRevalidate) {
      setHomeData(cached.data)
      setLoading(false)
      signalHomeDataReady()
      if (cached.isFresh) return
    }

    try {
      const data = await publicApi.getHome({ forceRevalidate })
      setHomeData(data)
    } catch {
      // Backend unconfigured or offline: fall back gracefully to centralized mockShowcase data
      if (!cached) {
        setHomeData(null)
      }
    } finally {
      setLoading(false)
      signalHomeDataReady()
    }
  }, [])

  useEffect(() => {
    fetchHome()
  }, [fetchHome])

  useEffect(() => {
    return subscribeVisibilityRevalidate(() => {
      fetchHome({ forceRevalidate: true })
    })
  }, [fetchHome])

  const settings = homeData?.settings || {}
  const heroSlides = Array.isArray(homeData?.heroSlides) ? homeData.heroSlides : []

  // Real DB content always takes priority when non-empty; otherwise show single mockShowcase config
  const dbCategories = Array.isArray(homeData?.categories) ? homeData.categories : []
  const displayCategories = dbCategories.length > 0 ? dbCategories : MOCK_CATEGORIES

  const dbNewArrivals = Array.isArray(homeData?.newArrivals) ? homeData.newArrivals : []
  const dbFeatured = Array.isArray(homeData?.featuredProducts) ? homeData.featuredProducts : []
  const dbSectionProducts = Array.isArray(homeData?.categorySections)
    ? homeData.categorySections.flatMap((s) => s.products || [])
    : []

  const hasLiveProducts = dbNewArrivals.length > 0 || dbFeatured.length > 0
  const showPrices = hasLiveProducts ? Boolean(settings.show_prices_publicly) : false

  const latestArrivals = hasLiveProducts
    ? (dbNewArrivals.length > 0 ? dbNewArrivals : dbFeatured).slice(0, 8)
    : MOCK_PRODUCTS.slice(0, 8)

  const showcasePool = useMemo(() => {
    if (!hasLiveProducts) return MOCK_PRODUCTS
    const map = new Map()
    for (const item of [...dbFeatured, ...dbNewArrivals, ...dbSectionProducts]) {
      if (item && !map.has(item.id)) map.set(item.id, item)
    }
    return Array.from(map.values())
  }, [hasLiveProducts, dbFeatured, dbNewArrivals, dbSectionProducts])

  const shopName = settings.shop_name || SHOP_CONFIG.name
  const city = settings.city || SHOP_CONFIG.city
  const phone = settings.phone || SHOP_CONFIG.phone
  const address = settings.address || SHOP_CONFIG.address
  const openingHours = settings.opening_hours || SHOP_CONFIG.openingHours
  const mapsUrl = settings.maps_url || SHOP_CONFIG.mapsUrl || buildAddressMapsUrl(address)
  const waHref = buildWhatsAppHref(
    settings.whatsapp_number || SHOP_CONFIG.whatsapp || phone,
    `Hello ${shopName}, I would like to enquire about wedding and celebration outfits.`
  )
  const callHref = buildCallHref(phone)
  const phoneDisplay = formatPhoneDisplay(phone) || SHOP_CONFIG.phoneDisplay

  const homeSchemas = [buildBusinessSchema(settings), buildWebSiteSchema(settings)]

  return (
    <div className="space-y-14 sm:space-y-20">
      <PublicSeo
        title={`${shopName} | ${SHOP_CONFIG.tagline} — Wedding & Occasion Couture Rental`}
        description={`Explore bridal lehengas, designer cholis, reception gowns, and Indo-Western sarees at ${shopName}. Available to rent or buy.`}
        canonicalPath="/"
        image="/og-share-image.png"
        jsonLd={homeSchemas}
      />

      {/* 2. Hero: Headline around "Wear Your Dream", short line, 2 CTAs & bespoke visual composition */}
      <SectionErrorBoundary
        name="hero"
        title="the hero showcase"
        onRetry={() => fetchHome({ forceRevalidate: true })}
      >
        {loading && !homeData ? (
          <section
            aria-label="Loading showcase banner"
            className="bg-gradient-to-br from-[#2A1C14] via-[#4A0814] to-[#7A1023] text-ivory py-16 sm:py-24"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-xl space-y-4 animate-pulse">
                <div className="h-3 w-36 bg-ivory/20 rounded" />
                <div className="h-12 w-3/4 bg-ivory/20 rounded" />
                <div className="h-4 w-2/3 bg-ivory/15 rounded" />
              </div>
            </div>
          </section>
        ) : (
          <HeroCarousel slides={heroSlides} settings={settings} waHref={waHref} />
        )}
      </SectionErrorBoundary>

      {/* 3. Shop by Category */}
      <SectionErrorBoundary name="categories" title="Shop by Category">
        <section
          id="shop-by-category"
          aria-labelledby="shop-by-category-heading"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8"
        >
          <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-brand font-bold uppercase tracking-[0.22em] text-gold-dark">
                Curated Silhouettes
              </p>
              <h2
                id="shop-by-category-heading"
                className="font-display text-3xl sm:text-4xl font-bold text-ink"
              >
                Shop by Category
              </h2>
            </div>
            <Link
              to="/collections"
              className="cta-arrow-group btn-interactive inline-flex items-center gap-1.5 text-sm font-semibold text-maroon hover:text-maroon-hover min-h-[44px]"
            >
              <span>Browse all categories</span>
              <ArrowRight className="w-4 h-4 cta-arrow" />
            </Link>
          </Reveal>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3.5 sm:gap-5">
            {displayCategories.slice(0, 6).map((cat, idx) => {
              const coverSrc = resolveCategoryCoverUrl(cat)
              const objPosClass = resolveCategoryObjectPosition(cat)
              return (
                <Reveal key={cat.id || cat.slug} index={idx} stepMs={45} maxDelayMs={240}>
                  <Link
                    to={`/collections/${encodeURIComponent(cat.slug)}`}
                    className="group product-card-interactive cta-arrow-group aspect-square sm:aspect-[4/3] relative block rounded-2xl overflow-hidden border border-sand bg-ivory shadow-xs hover:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
                  >
                    <OptimizedImage
                      src={coverSrc}
                      alt={cat.name}
                      width={540}
                      widths={[360, 540]}
                      sizes="(max-width: 640px) 48vw, 33vw"
                      priority={idx < 4}
                      className={`w-full h-full object-cover ${objPosClass} boutique-zoom-img pointer-events-none select-none`}
                      fallback={<CategoryTileIcon slug={cat.slug} name={cat.name} />}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 z-10 bg-gradient-to-t from-[#4A0814]/95 via-[#4A0814]/35 to-transparent pointer-events-none"
                    />
                    <div className="absolute inset-x-0 bottom-0 z-20 p-3 sm:p-5 text-white">
                      <h3 className="font-display text-sm sm:text-xl font-bold leading-snug">
                        {cat.name}
                      </h3>
                      <p className="mt-0.5 sm:mt-1 inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-gold-light whitespace-nowrap">
                        <span className="sm:hidden">Explore</span>
                        <span className="hidden sm:inline">Explore Collection</span>
                        <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 cta-arrow flex-shrink-0" />
                      </p>
                    </div>
                  </Link>
                </Reveal>
              )
            })}
          </div>
        </section>
      </SectionErrorBoundary>

      {/* 4. Latest Arrivals (8 sample products with Rent/Buy tag, no real prices) */}
      <SectionErrorBoundary name="arrivals" title="Latest Arrivals">
        <section
          id="latest-arrivals"
          aria-labelledby="latest-arrivals-heading"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8"
        >
          <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <p className="text-[11px] font-brand font-bold uppercase tracking-[0.22em] text-gold-dark">
                  Fresh From The Atelier
                </p>
                <span className="px-2.5 py-0.5 rounded-full bg-gold-light text-ink border border-gold/50 text-[10px] font-bold uppercase tracking-wider">
                  Rent or Buy
                </span>
              </div>
              <h2
                id="latest-arrivals-heading"
                className="font-display text-3xl sm:text-4xl font-bold text-ink"
              >
                Latest Arrivals
              </h2>
            </div>
            <Link
              to="/new-arrivals"
              className="cta-arrow-group btn-interactive inline-flex items-center gap-1.5 text-sm font-semibold text-maroon hover:text-maroon-hover min-h-[44px]"
            >
              <span>View all arrivals</span>
              <ArrowRight className="w-4 h-4 cta-arrow" />
            </Link>
          </Reveal>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
            {latestArrivals.map((product, idx) => (
              <Reveal key={product.id} index={idx} stepMs={45} maxDelayMs={280}>
                <PublicProductCard product={product} showPrices={showPrices} />
              </Reveal>
            ))}
          </div>
        </section>
      </SectionErrorBoundary>

      {/* 5. Rent or Buy Section with Smooth Switch */}
      <RentOrBuySection products={showcasePool} showPrices={showPrices} />

      {/* 6. How Renting Works: Choose, Book Dates, Pick Up, Return */}
      <section
        id="how-renting-works"
        aria-labelledby="how-renting-works-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8"
      >
        <Reveal className="text-center max-w-2xl mx-auto space-y-2.5">
          <p className="text-[11px] font-brand font-bold uppercase tracking-[0.24em] text-gold-dark">
            Effortless Rental Experience
          </p>
          <h2
            id="how-renting-works-heading"
            className="font-display text-3xl sm:text-4xl font-bold text-ink"
          >
            How Renting Works
          </h2>
          <OrnamentalDivider />
          <p className="text-sm sm:text-base text-ink-muted">
            Four clear steps from selecting your dream outfit to returning it smoothly after your celebration.
          </p>
        </Reveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {HOW_RENTING_STEPS.map((item, idx) => {
            const StepIcon = STEP_ICONS[idx] || Sparkles
            return (
              <Reveal key={item.step} index={idx} stepMs={45} maxDelayMs={200}>
                <div className="h-full bg-surface border border-sand rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4 hover:border-gold/70 transition-colors">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-maroon text-gold-light font-brand font-bold text-sm shadow-xs">
                        {item.step}
                      </span>
                      <StepIcon aria-hidden="true" className="w-4 h-4 text-gold" />
                    </div>
                    <h3 className="font-display text-xl font-bold text-ink">{item.title}</h3>
                    <p className="text-sm text-ink-muted leading-relaxed">{item.description}</p>
                  </div>
                  <div className="h-0.5 w-12 rounded-full bg-gold/45" aria-hidden="true" />
                </div>
              </Reveal>
            )
          })}
        </div>

        <div className="text-center">
          <Link
            to="/collections?mode=rent"
            className="cta-arrow-group btn-interactive inline-flex items-center gap-2 text-sm font-semibold text-maroon hover:text-maroon-hover min-h-[44px]"
          >
            <span>Browse outfits available to rent</span>
            <ArrowRight className="w-4 h-4 cta-arrow" />
          </Link>
        </div>
      </section>

      {/* 7. Why BJ Rental */}
      <section
        id="why-bj-rental"
        aria-labelledby="why-bj-rental-heading"
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8"
      >
        <Reveal className="text-center max-w-2xl mx-auto space-y-2.5">
          <p className="text-[11px] font-brand font-bold uppercase tracking-[0.24em] text-gold-dark">
            {shopName} · {SHOP_CONFIG.tagline}
          </p>
          <h2
            id="why-bj-rental-heading"
            className="font-display text-3xl sm:text-4xl font-bold text-ink"
          >
            Why {shopName}
          </h2>
          <OrnamentalDivider />
        </Reveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
          {WHY_BJ_RENTAL.map((pillar, idx) => {
            const Icon = WHY_ICONS[pillar.key] || CheckCircle2
            return (
              <Reveal key={pillar.key} index={idx} stepMs={45} maxDelayMs={200}>
                <div className="h-full bg-ivory-soft/65 border border-sand rounded-2xl p-5 sm:p-6 space-y-3 shadow-xs">
                  <div className="w-10 h-10 rounded-xl bg-maroon-light text-maroon border border-maroon-border flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-ink">{pillar.title}</h3>
                  <p className="text-sm text-ink-muted leading-relaxed">{pillar.description}</p>
                </div>
              </Reveal>
            )
          })}
        </div>
      </section>

      {/* 8. Visit or Contact */}
      <SectionErrorBoundary name="visit" title="Showroom Visit Information">
        <Reveal
          as="section"
          id="visit"
          aria-labelledby="visit-heading"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="bg-maroon-deep text-ivory rounded-2xl p-6 sm:p-10 lg:p-12 grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center heritage-pattern border border-gold/30 shadow-sm">
            <div className="md:col-span-7 space-y-4">
              <p className="text-[11px] font-brand font-bold uppercase tracking-[0.24em] text-gold-light">
                Showroom Visits &amp; Styling Enquiries
              </p>
              <h2
                id="visit-heading"
                className="font-display text-3xl sm:text-4xl font-bold text-white"
              >
                Visit or Contact {shopName}
              </h2>
              {address && (
                <p className="text-sm sm:text-base text-ivory/90 flex items-start gap-2.5">
                  <MapPin className="w-5 h-5 text-gold-light flex-shrink-0 mt-0.5" />
                  <span>{address}</span>
                </p>
              )}
              {openingHours && (
                <p className="text-sm text-ivory/85 flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-gold-light flex-shrink-0" />
                  <span>{openingHours}</span>
                </p>
              )}
              {callHref && phoneDisplay && (
                <p className="text-sm text-ivory/90 flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-gold-light flex-shrink-0" />
                  <a
                    href={callHref}
                    onClick={() => trackPhoneClick('home_visit')}
                    className="hover:text-gold-light font-semibold underline-offset-4 hover:underline"
                  >
                    {phoneDisplay}
                  </a>
                </p>
              )}
            </div>

            <div className="md:col-span-5 flex flex-col gap-3">
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackWhatsAppClick('home_visit', 'general')}
                  className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-gold-light hover:bg-ivory text-ink font-bold text-sm shadow"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Enquire on WhatsApp</span>
                </a>
              )}
              <Link
                to="/contact"
                className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl border border-gold-light/50 bg-maroon/70 hover:bg-maroon text-white font-semibold text-sm"
              >
                <span>Request Callback / Visit</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackDirectionsClick('home_visit')}
                  className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl border border-white/25 hover:bg-white/10 text-ivory font-semibold text-sm"
                >
                  <MapPin className="w-4 h-4 text-gold-light" />
                  <span>Get Directions</span>
                </a>
              )}
            </div>
          </div>
        </Reveal>
      </SectionErrorBoundary>
    </div>
  )
}
