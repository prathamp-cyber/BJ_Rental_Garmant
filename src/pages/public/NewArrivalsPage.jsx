import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Sparkles, Loader2, RefreshCw } from 'lucide-react'
import { publicApi, subscribeVisibilityRevalidate } from '../../lib/publicApi'
import { usePublicSite } from '../../components/public/PublicLayout'
import NewArrivalCard from '../../components/public/NewArrivalCard'
import OptimizedImage from '../../components/public/OptimizedImage'
import ProductPlaceholder from '../../components/public/ProductPlaceholder'
import PublicPrice from '../../components/public/PublicPrice'
import PublicSeo from '../../components/public/PublicSeo'
import CollectionsBanner from '../../components/public/CollectionsBanner'
import Reveal from '../../components/public/Reveal'
import { SHOP_CONFIG, SITE_ORIGIN } from '../../config/shop'
import { MOCK_CATEGORIES, getMockProducts } from '../../config/mockShowcase'

const PAGE_SIZE = 12

export default function NewArrivalsPage() {
  const { settings } = usePublicSite() || {}
  const [searchParams, setSearchParams] = useSearchParams()

  const rawCategory = searchParams.get('category') || 'ALL'
  const rawMode = String(searchParams.get('mode') || 'ALL').toLowerCase()
  const activeMode =
    settings?.show_rent_section === false
      ? rawMode === 'buy'
        ? 'buy'
        : 'ALL'
      : rawMode === 'rent' || rawMode === 'buy'
        ? rawMode
        : 'ALL'

  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)

  const [heroFeature, setHeroFeature] = useState(null)
  const activeReqRef = useRef(0)

  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const showPrices = Boolean(settings?.show_prices_publicly)
  const showRentSection = settings?.show_rent_section !== false

  useEffect(() => {
    let active = true
    publicApi
      .getCategories()
      .then((list) => {
        if (!active) return
        setCategories(Array.isArray(list) && list.length > 0 ? list : MOCK_CATEGORIES)
      })
      .catch(() => {
        if (active) setCategories(MOCK_CATEGORIES)
      })
    return () => {
      active = false
    }
  }, [])

  const fetchArrivals = useCallback(
    async ({ targetPage = 1, append = false, forceRevalidate = false } = {}) => {
      const reqId = ++activeReqRef.current
      if (append) {
        setLoadingMore(true)
      } else {
        setLoading(true)
        setError(null)
      }

      try {
        const isUnfiltered = rawCategory === 'ALL' && activeMode === 'ALL'
        const res = await publicApi.getProducts({
          page: targetPage,
          pageSize: PAGE_SIZE,
          category: rawCategory,
          mode: activeMode === 'ALL' ? 'ALL' : activeMode,
          sort: 'newest',
          forceRevalidate,
        })

        if (activeReqRef.current !== reqId) return

        let fetched = Array.isArray(res?.products) ? res.products : []
        let count = Number(res?.totalCount ?? res?.count ?? fetched.length)

        if (count === 0) {
          const anyLive =
            isUnfiltered ? res : await publicApi.getProducts({ page: 1, pageSize: 1 }).catch(() => null)
          if (!anyLive || Number(anyLive?.totalCount ?? 0) === 0) {
            fetched = getMockProducts({
              category: rawCategory,
              mode: activeMode === 'ALL' ? 'ALL' : activeMode,
              sort: 'newest',
            })
            count = fetched.length
          }
        }

        setTotalCount(count)
        setPage(targetPage)

        if (append) {
          setProducts((prev) => {
            const seen = new Set(prev.map((p) => p.id))
            const next = [...prev]
            for (const item of fetched) {
              if (!seen.has(item.id)) next.push(item)
            }
            return next
          })
        } else {
          setProducts(fetched)
          if (rawCategory === 'ALL' && activeMode === 'ALL') {
            const leadWithPhoto =
              fetched.find((p) => Boolean(p.cover_url || p.photos?.[0]?.url)) || fetched[0] || null
            setHeroFeature(leadWithPhoto)
          }
        }
      } catch (err) {
        if (activeReqRef.current !== reqId) return
        if (!append) {
          const mockList = getMockProducts({
            category: rawCategory,
            mode: activeMode === 'ALL' ? 'ALL' : activeMode,
            sort: 'newest',
          })
          setTotalCount(mockList.length)
          setPage(1)
          setProducts(mockList)
          if (rawCategory === 'ALL' && activeMode === 'ALL') {
            setHeroFeature(mockList[0] || null)
          }
          setError(null)
        } else {
          setError(err?.message || 'Unable to load latest arrivals right now.')
        }
      } finally {
        if (activeReqRef.current === reqId) {
          setLoading(false)
          setLoadingMore(false)
        }
      }
    },
    [rawCategory, activeMode]
  )

  useEffect(() => {
    fetchArrivals({ targetPage: 1, append: false })
  }, [fetchArrivals])

  useEffect(() => {
    return subscribeVisibilityRevalidate(() => {
      fetchArrivals({ targetPage: 1, append: false, forceRevalidate: true })
    })
  }, [fetchArrivals])

  const updateFilter = (nextCategory, nextMode) => {
    const params = new URLSearchParams()
    if (nextCategory && nextCategory !== 'ALL') {
      params.set('category', nextCategory)
    }
    if (nextMode && nextMode !== 'ALL') {
      params.set('mode', nextMode)
    }
    setSearchParams(params, { replace: false })
  }

  const isUnfiltered = rawCategory === 'ALL' && activeMode === 'ALL'
  const showFeaturedSpotlight = isUnfiltered && products.length > 0
  const featuredProducts = showFeaturedSpotlight ? products.slice(0, 3) : []
  const gridProducts = showFeaturedSpotlight ? products.slice(3) : products
  const remainingCount = Math.max(0, totalCount - products.length)

  const heroCoverUrl = heroFeature?.cover_url || heroFeature?.photos?.[0]?.url || ''

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: 'New Arrivals', item: `${SITE_ORIGIN}/new-arrivals` },
    ],
  }

  return (
    <div className="bg-cream min-h-screen overflow-x-clip">
      <PublicSeo
        title={`Just Arrived — New Bridal, Engagement & Reception Couture | ${shopName}`}
        description={`Discover the latest additions to our collection — freshly curated Bridal, Engagement, and Reception outfits, Cholis, Gowns, and Indo-Western Sarees at ${shopName}.`}
        canonicalPath="/new-arrivals"
        image={heroCoverUrl || '/og-share-image.png'}
        jsonLd={breadcrumbJsonLd}
      />

      <CollectionsBanner placement="new_arrivals" />

      {/* A. Editorial Hero Section */}
      <section className="border-b border-beige bg-gradient-to-b from-beige/40 to-cream">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-10 sm:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <Reveal className="lg:col-span-6 space-y-4 sm:space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-brown-mid">
                <Sparkles className="w-3.5 h-3.5 text-tan" />
                <span>Season Launch · {shopName}</span>
              </div>

              <h1 className="font-sans text-[clamp(1.75rem,4.5vw,3rem)] font-semibold text-ink tracking-tight leading-[1.12]">
                Just Arrived
              </h1>

              <p className="text-base sm:text-lg text-ink-muted max-w-lg leading-relaxed">
                Discover the latest additions to our collection — freshly curated Bridal, Engagement, and Reception outfits including designer Cholis, Gowns, and Indo-Western Sarees.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#new-arrivals-catalogue"
                  className="btn-interactive inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-brown hover:bg-brown-mid text-cream text-sm font-semibold shadow-xs transition-colors"
                >
                  <span>Explore Latest Pieces</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
                <Link
                  to="/collections"
                  className="btn-interactive inline-flex items-center justify-center px-6 py-3 min-h-[44px] rounded-xl border border-beige bg-surface hover:border-brown text-ink hover:text-brown text-sm font-semibold transition-colors"
                >
                  Browse Full Collections
                </Link>
              </div>
            </Reveal>

            <Reveal delay={120} className="lg:col-span-6">
              <div className="mx-auto max-w-[380px] sm:max-w-[420px] lg:max-w-[440px]">
                <div className="rounded-2xl overflow-hidden border border-beige bg-surface shadow-sm">
                  {heroFeature ? (
                    <Link
                      to={`/product/${encodeURIComponent(heroFeature.slug)}`}
                      className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tan"
                    >
                      <div className="relative aspect-[4/5] w-full bg-beige/40 overflow-hidden flex items-center justify-center">
                        <OptimizedImage
                          src={heroCoverUrl}
                          alt={heroFeature.photos?.[0]?.alt_text || heroFeature.name}
                          width={900}
                          widths={[480, 768, 960]}
                          sizes="(max-width: 1024px) 92vw, 440px"
                          priority
                          className="w-full h-full object-contain object-center transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                          fallback={
                            <ProductPlaceholder
                              name={heroFeature.name}
                              category={heroFeature.category}
                              variant="card"
                            />
                          }
                        />
                      </div>
                      <div className="border-t border-beige bg-surface px-4 py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="inline-block text-xs font-medium text-brown-mid">
                            New · {heroFeature.category || 'Season Edit'}
                          </span>
                          <h2 className="font-sans text-base sm:text-lg font-semibold text-ink truncate group-hover:text-brown transition-colors">
                            {heroFeature.name}
                          </h2>
                          <PublicPrice
                            showPrices={showPrices}
                            prices={heroFeature.prices}
                            mode={
                              heroFeature.available_for_sale && !heroFeature.available_for_rent
                                ? 'buy'
                                : heroFeature.available_for_rent && !heroFeature.available_for_sale
                                  ? 'rent'
                                  : 'all'
                            }
                            className="mt-0.5"
                          />
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-beige bg-beige/40 text-xs font-semibold text-brown group-hover:bg-brown group-hover:text-white group-hover:border-brown transition-colors flex-shrink-0">
                          <span>View</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </Link>
                  ) : (
                    <div className="aspect-[4/5] w-full">
                      <ProductPlaceholder
                        name="New Season Edit"
                        category={shopName}
                        variant="card"
                      />
                    </div>
                  )}
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* D. New Arrivals Categories & Availability Bar */}
      <section
        id="new-arrivals-catalogue"
        className="border-b border-beige bg-surface/80 sticky top-[var(--header-h,64px)] z-20 backdrop-blur-sm"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 lg:gap-4">
          <div className="w-full lg:flex-1 min-w-0">
            <nav
              aria-label="New arrivals categories"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 lg:pb-0 scroll-smooth"
            >
              <button
                type="button"
                onClick={() => updateFilter('ALL', activeMode)}
                className={`flex-shrink-0 px-4 py-2 min-h-[40px] text-xs font-bold uppercase tracking-[0.14em] whitespace-nowrap transition-colors cursor-pointer border ${
                  rawCategory === 'ALL'
                    ? 'bg-brown text-cream border-brown'
                    : 'bg-cream text-ink-muted border-beige hover:border-brown hover:text-brown'
                }`}
              >
                All Arrivals
              </button>

              {categories.map((cat) => {
                const active = rawCategory === cat.slug
                return (
                  <button
                    key={cat.id || cat.slug}
                    type="button"
                    onClick={() => updateFilter(cat.slug, activeMode)}
                    className={`flex-shrink-0 px-4 py-2 min-h-[40px] text-xs font-bold uppercase tracking-[0.14em] whitespace-nowrap transition-colors cursor-pointer border ${
                      active
                        ? 'bg-brown text-cream border-brown'
                        : 'bg-cream text-ink-muted border-beige hover:border-brown hover:text-brown'
                    }`}
                  >
                    {cat.name}
                  </button>
                )
              })}
            </nav>
          </div>

          {showRentSection && (
            <div
              role="group"
              aria-label="Filter by availability"
              className="flex items-center gap-1.5 flex-shrink-0 self-start lg:self-auto lg:pl-3 lg:border-l lg:border-beige"
            >
              {[
                { key: 'ALL', label: 'All' },
                { key: 'rent', label: 'Rent' },
                { key: 'buy', label: 'Buy' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => updateFilter(rawCategory, opt.key)}
                  className={`px-3 py-1.5 min-h-[36px] text-[11px] font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer border ${
                    activeMode === opt.key
                      ? 'border-tan bg-beige text-ink'
                      : 'border-beige bg-cream text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-16 sm:space-y-20">
        {loading ? (
          <div className="py-20 text-center space-y-3">
            <Loader2 className="w-7 h-7 animate-spin text-brown mx-auto" />
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
              Curating New Arrivals...
            </p>
          </div>
        ) : error ? (
          <div className="max-w-lg mx-auto bg-surface border border-beige p-8 text-center space-y-4">
            <p className="text-sm text-ink-muted">{error}</p>
            <button
              type="button"
              onClick={() => fetchArrivals({ targetPage: 1, append: false, forceRevalidate: true })}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-brown text-cream text-xs font-bold uppercase tracking-[0.14em] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry</span>
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="max-w-xl mx-auto border border-beige bg-surface p-10 sm:p-14 text-center space-y-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brown-mid">
              {rawCategory === 'ALL' ? 'Season Preview' : 'Category Filter'}
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-ink">
              {rawCategory === 'ALL' && activeMode === 'ALL'
                ? 'New Season Pieces Arriving Soon'
                : 'No New Arrivals in This Selection'}
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              {rawCategory === 'ALL' && activeMode === 'ALL'
                ? 'Our atelier is preparing new handcrafted designs. Explore our signature collections in the meantime.'
                : 'Try viewing all new arrivals or explore our full collections catalogue.'}
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              {!isUnfiltered && (
                <button
                  type="button"
                  onClick={() => updateFilter('ALL', 'ALL')}
                  className="px-5 py-2.5 min-h-[44px] bg-brown text-cream text-xs font-bold uppercase tracking-[0.14em] cursor-pointer"
                >
                  View All New Arrivals
                </button>
              )}
              <Link
                to="/collections"
                className="px-5 py-2.5 min-h-[44px] border border-beige text-ink hover:border-brown hover:text-brown text-xs font-bold uppercase tracking-[0.14em] inline-flex items-center gap-2"
              >
                <span>Browse Collections</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* B. Featured New Arrivals (Asymmetric Spotlight) */}
            {showFeaturedSpotlight && featuredProducts.length > 0 && (
              <section aria-labelledby="featured-arrivals-heading" className="space-y-8">
                <Reveal className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-beige pb-5">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brown-mid">
                      Curated Highlights
                    </p>
                    <h2
                      id="featured-arrivals-heading"
                      className="font-display text-3xl sm:text-4xl font-bold text-ink mt-1"
                    >
                      Featured New Arrivals
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-ink-muted max-w-sm">
                    Standout garments most recently added to the {shopName} wardrobe.
                  </p>
                </Reveal>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
                  <div className={featuredProducts.length > 1 ? 'lg:col-span-7' : 'lg:col-span-8 lg:col-start-3'}>
                    <NewArrivalCard
                      product={featuredProducts[0]}
                      showPrices={showPrices}
                      activeMode={activeMode}
                      priority
                      variant="spotlight-lead"
                    />
                  </div>

                  {featuredProducts.length > 1 && (
                    <div className="lg:col-span-5 flex flex-col gap-6">
                      {featuredProducts.slice(1).map((item) => (
                        <NewArrivalCard
                          key={item.id}
                          product={item}
                          showPrices={showPrices}
                          activeMode={activeMode}
                          variant="spotlight-horizontal"
                        />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* C. Latest Arrivals Product Grid */}
            {(gridProducts.length > 0 || !showFeaturedSpotlight) && (
              <section aria-labelledby="latest-arrivals-grid-heading" className="space-y-8">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-beige pb-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brown-mid">
                      Newest First
                    </p>
                    <h2
                      id="latest-arrivals-grid-heading"
                      className="font-display text-2xl sm:text-3xl font-bold text-ink mt-1"
                    >
                      {showFeaturedSpotlight
                        ? 'More Latest Additions'
                        : rawCategory !== 'ALL'
                          ? `${categories.find((c) => c.slug === rawCategory)?.name || 'Selected'} — New Arrivals`
                          : 'Latest Additions'}
                    </h2>
                  </div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                    {totalCount} {totalCount === 1 ? 'Piece' : 'Pieces'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10 sm:gap-x-8 sm:gap-y-12">
                  {gridProducts.map((product) => (
                    <NewArrivalCard
                      key={product.id}
                      product={product}
                      showPrices={showPrices}
                      activeMode={activeMode}
                      variant="editorial"
                    />
                  ))}
                </div>

                {remainingCount > 0 && (
                  <div className="pt-6 text-center">
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => fetchArrivals({ targetPage: page + 1, append: true })}
                      className="btn-interactive inline-flex items-center justify-center gap-2 px-8 py-3.5 min-h-[44px] border border-brown text-brown hover:bg-brown hover:text-cream text-xs font-bold uppercase tracking-[0.16em] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {loadingMore ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading More...</span>
                        </>
                      ) : (
                        <span>Load More Pieces ({remainingCount} remaining)</span>
                      )}
                    </button>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
