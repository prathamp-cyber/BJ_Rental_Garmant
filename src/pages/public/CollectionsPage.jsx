import React, { useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from 'react'
import { useParams, useSearchParams, useNavigate, Link } from 'react-router-dom'
import { Search, AlertCircle, RefreshCw, Shirt, X, MessageCircle, ChevronDown, ArrowRight, SlidersHorizontal, Check } from 'lucide-react'
import { publicApi, buildWhatsAppHref, subscribeVisibilityRevalidate } from '../../lib/publicApi'
import { ACCESSORY_CATEGORY_SLUGS, normalizeSizesList } from '../../lib/sizes'
import { formatErrorMessage } from '../../lib/httpClient'
import { buildBusinessSchema, buildBreadcrumbSchema } from '../../lib/schema'
import { trackCollectionVisit, trackModeSelection, trackWhatsAppClick } from '../../lib/analytics'
import { usePublicSite } from '../../components/public/PublicLayout'
import { normalizePublicMode } from '../../components/public/ModeSwitch'
import CategoryCarousel from '../../components/public/CategoryCarousel'
import CollectionsBanner from '../../components/public/CollectionsBanner'
import CategoryTileIcon from '../../components/public/CategoryTileIcon'
import PublicProductCard from '../../components/public/PublicProductCard'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import PublicSeo from '../../components/public/PublicSeo'
import Reveal from '../../components/public/Reveal'
import { SHOP_CONFIG } from '../../config/shop'
import { MOCK_PRODUCTS, getMockProducts } from '../../config/mockShowcase'

const PAGE_SIZE = 24

const CATEGORY_SEO_META = {
  bridal: {
    intro:
      'Handcrafted bridal outfits and couture silhouettes curated to buy or rent with attentive in-person trials.',
    guideTo: '/bridal-outfits',
    guideLabel: 'Read Bridal Couture Guide',
  },
  engagement: {
    intro:
      'Luminous engagement outfits, sculpted silhouettes, and pastel couture curated for memorable ring ceremonies.',
    guideTo: '/engagement-outfits',
    guideLabel: 'Explore Engagement Guide',
  },
  reception: {
    intro:
      'Evening gowns, structured couture, and reception silhouettes finished for evening celebration—available to buy or rent.',
    guideTo: '/reception-outfits',
    guideLabel: 'View Reception Guide',
  },
  cholis: {
    intro:
      'Designer cholis and festive lehenga-choli ensembles featuring refined embroidery—available to buy or rent.',
    guideTo: '/cholis',
    guideLabel: 'Explore Cholis Guide',
  },
  gowns: {
    intro:
      'Flowing designer gowns tailored for engagement soirées, sangeet nights, and receptions—available to buy or rent.',
    guideTo: '/designer-gowns',
    guideLabel: 'Explore Designer Gowns Guide',
  },
  'indo-western-sarees': {
    intro:
      'Pre-draped and fusion Indo-Western sarees tailored for effortless poise and modern wedding elegance.',
    guideTo: '/indo-western-sarees',
    guideLabel: 'Explore Indo-Western Sarees Guide',
  },
}

export default function CollectionsPage() {
  const { categorySlug } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { settings, categories } = usePublicSite()

  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const showPrices = Boolean(settings?.show_prices_publicly)

  const activeCategory = categorySlug || searchParams.get('category') || 'ALL'
  const urlSearch = searchParams.get('search') || ''
  const activeSort = searchParams.get('sort') || 'featured'
  const activeFeatured = searchParams.get('featured') || 'ALL'
  const activeMode = normalizePublicMode(searchParams.get('mode') || 'all', { allowAll: true })
  const isAccessoryCategory = ACCESSORY_CATEGORY_SLUGS.has(activeCategory.toLowerCase())
  const rawSizesParam = searchParams.get('sizes') || ''
  const selectedSizes = useMemo(
    () => (isAccessoryCategory ? [] : normalizeSizesList(rawSizesParam)),
    [isAccessoryCategory, rawSizesParam]
  )
  const activeSizesKey = selectedSizes.join(',')

  const initialCache = publicApi.getCachedProducts({
    page: 1,
    pageSize: PAGE_SIZE,
    category: activeCategory,
    listingType: 'ALL',
    mode: activeMode === 'all' ? 'ALL' : activeMode,
    featured: activeFeatured,
    search: urlSearch,
    sizes: activeSizesKey,
    sort: activeSort,
  })

  const [searchInput, setSearchInput] = useState(urlSearch)
  const [products, setProducts] = useState(() => initialCache?.data?.products || [])
  const [totalCount, setTotalCount] = useState(() => initialCache?.data?.totalCount || 0)
  const [availableSizes, setAvailableSizes] = useState(() => initialCache?.data?.availableSizes || [])
  const [desktopSizeOpen, setDesktopSizeOpen] = useState(false)
  const [mobileSizeOpen, setMobileSizeOpen] = useState(false)
  const [modeCounts, setModeCounts] = useState({ all: null, buy: null, rent: null })
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(() => !initialCache)
  const [loadingMore, setLoadingMore] = useState(false)
  const [lockedMinHeight, setLockedMinHeight] = useState(null)
  const [error, setError] = useState(null)
  const [loadMoreError, setLoadMoreError] = useState(null)

  const gridStageRef = useRef(null)
  const sizePopoverRef = useRef(null)
  const savedScrollYRef = useRef(null)
  const userScrolledRef = useRef(false)
  const reqSeqRef = useRef(0)
  const countsSeqRef = useRef(0)
  const loadingMoreRef = useRef(false)

  useEffect(() => {
    setSearchInput(urlSearch)
  }, [urlSearch])

  useEffect(() => {
    const markUserScroll = () => {
      userScrolledRef.current = true
    }
    const onKeyScroll = (e) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
        userScrolledRef.current = true
      }
    }
    window.addEventListener('wheel', markUserScroll, { passive: true })
    window.addEventListener('touchmove', markUserScroll, { passive: true })
    window.addEventListener('keydown', onKeyScroll, { passive: true })
    return () => {
      window.removeEventListener('wheel', markUserScroll)
      window.removeEventListener('touchmove', markUserScroll)
      window.removeEventListener('keydown', onKeyScroll)
    }
  }, [])

  const updateQueryParam = useCallback(
    (key, value) => {
      const next = new URLSearchParams(searchParams)
      if (
        !value ||
        value === 'ALL' ||
        (key === 'mode' && value === 'all') ||
        (key === 'sort' && value === 'featured')
      ) {
        next.delete(key)
      } else {
        next.set(key, value)
      }
      setSearchParams(next, { replace: true, preventScrollReset: true })
    },
    [searchParams, setSearchParams]
  )

  // Debounce search input synced to URL query string
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput.trim() !== urlSearch) {
        updateQueryParam('search', searchInput.trim())
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInput, urlSearch, updateQueryParam])

  const fetchProductsPage = useCallback(
    async (pageNum, append = false, { forceRevalidate = false } = {}) => {
      if (append && loadingMoreRef.current) return
      const seq = append ? reqSeqRef.current : ++reqSeqRef.current

      const queryOpts = {
        page: pageNum,
        pageSize: PAGE_SIZE,
        category: activeCategory,
        listingType: 'ALL',
        mode: activeMode === 'all' ? 'ALL' : activeMode,
        featured: activeFeatured,
        search: urlSearch,
        sizes: activeSizesKey,
        sort: activeSort,
      }

      if (append) {
        loadingMoreRef.current = true
        setLoadingMore(true)
        setLoadMoreError(null)
      } else {
        const cached = publicApi.getCachedProducts(queryOpts)
        if (cached && !forceRevalidate) {
          setTotalCount(cached.data.totalCount)
          setAvailableSizes(cached.data.availableSizes || [])
          setModeCounts((prev) => ({ ...prev, [activeMode]: cached.data.totalCount }))
          setPage(pageNum)
          setProducts(cached.data.products || [])
          setLoading(false)
          setError(null)
          setLoadMoreError(null)
          if (cached.isFresh) return
        } else if (!cached) {
          setLoading(true)
          setError(null)
          setLoadMoreError(null)
        }
      }

      try {
        const res = await publicApi.getProducts({ ...queryOpts, forceRevalidate })
        if (reqSeqRef.current !== seq) return
        let useMock = false
        if ((res.totalCount ?? 0) === 0) {
          if (activeCategory === 'ALL' && activeMode === 'all' && !urlSearch && !activeSizesKey && activeFeatured === 'ALL') {
            useMock = true
          } else {
            const anyLive = await publicApi.getProducts({ page: 1, pageSize: 1 }).catch(() => null)
            if (!anyLive || (anyLive.totalCount ?? 0) === 0) {
              useMock = true
            }
          }
        }
        if (useMock) {
          const mockFiltered = getMockProducts(queryOpts)
          const mockSizes = Array.from(
            new Set(mockFiltered.flatMap((p) => p.available_sizes || []))
          ).map((value) => ({
            value,
            count: mockFiltered.filter((p) => (p.available_sizes || []).includes(value)).length,
          }))
          setTotalCount(mockFiltered.length)
          setAvailableSizes(mockSizes)
          setModeCounts((prev) => ({ ...prev, [activeMode]: mockFiltered.length }))
          setPage(1)
          setProducts(mockFiltered)
          setError(null)
        } else {
          setTotalCount(res.totalCount)
          setAvailableSizes(res.availableSizes || [])
          setModeCounts((prev) => ({ ...prev, [activeMode]: res.totalCount }))
          setPage(pageNum)
          setProducts((prev) => (append ? [...prev, ...(res.products || [])] : res.products || []))
          setError(null)
        }
        setLoading(false)
        setLoadingMore(false)
        loadingMoreRef.current = false
      } catch (err) {
        if (reqSeqRef.current !== seq) return
        if (!append) {
          // Demo fallback when backend/database is unavailable or unconfigured
          const mockFiltered = getMockProducts(queryOpts)
          const mockSizes = Array.from(
            new Set(MOCK_PRODUCTS.flatMap((p) => p.available_sizes || []))
          ).map((value) => ({
            value,
            count: mockFiltered.filter((p) => (p.available_sizes || []).includes(value)).length,
          }))
          setTotalCount(mockFiltered.length)
          setAvailableSizes(mockSizes)
          setPage(1)
          setProducts(mockFiltered)
          setError(null)
          setLoading(false)
        } else {
          const msg = formatErrorMessage(err, 'Unable to load collection items.')
          setLoadMoreError(msg)
          setLoadingMore(false)
          loadingMoreRef.current = false
        }
      }
    },
    [activeCategory, activeFeatured, activeMode, urlSearch, activeSizesKey, activeSort]
  )

  useEffect(() => {
    fetchProductsPage(1, false)
    trackCollectionVisit(activeCategory, activeMode)
    return () => {
      reqSeqRef.current += 1
    }
  }, [fetchProductsPage, activeCategory, activeMode])

  useEffect(() => {
    return subscribeVisibilityRevalidate(() => {
      fetchProductsPage(1, false, { forceRevalidate: true })
    })
  }, [fetchProductsPage])

  // Keep per-mode result counts fresh when filters change
  useEffect(() => {
    const seq = ++countsSeqRef.current

    Promise.all([
      publicApi.getProducts({
        page: 1,
        pageSize: 1,
        category: activeCategory,
        mode: 'ALL',
        featured: activeFeatured,
        search: urlSearch,
        sizes: activeSizesKey,
      }),
      publicApi.getProducts({
        page: 1,
        pageSize: 1,
        category: activeCategory,
        mode: 'buy',
        featured: activeFeatured,
        search: urlSearch,
        sizes: activeSizesKey,
      }),
      publicApi.getProducts({
        page: 1,
        pageSize: 1,
        category: activeCategory,
        mode: 'rent',
        featured: activeFeatured,
        search: urlSearch,
        sizes: activeSizesKey,
      }),
    ])
      .then(async ([allRes, buyRes, rentRes]) => {
        if (countsSeqRef.current !== seq) return
        if ((allRes.totalCount ?? 0) === 0) {
          const anyLive = await publicApi.getProducts({ page: 1, pageSize: 1 }).catch(() => null)
          if (countsSeqRef.current !== seq) return
          if (!anyLive || (anyLive.totalCount ?? 0) === 0) {
            setModeCounts({
              all: getMockProducts({ category: activeCategory, mode: 'ALL', featured: activeFeatured, search: urlSearch, sizes: activeSizesKey }).length,
              buy: getMockProducts({ category: activeCategory, mode: 'buy', featured: activeFeatured, search: urlSearch, sizes: activeSizesKey }).length,
              rent: getMockProducts({ category: activeCategory, mode: 'rent', featured: activeFeatured, search: urlSearch, sizes: activeSizesKey }).length,
            })
            return
          }
        }
        setModeCounts({
          all: allRes.totalCount,
          buy: buyRes.totalCount,
          rent: rentRes.totalCount,
        })
      })
      .catch(() => {
        if (countsSeqRef.current !== seq) return
        setModeCounts({
          all: getMockProducts({ category: activeCategory, mode: 'ALL', featured: activeFeatured, search: urlSearch, sizes: activeSizesKey }).length,
          buy: getMockProducts({ category: activeCategory, mode: 'buy', featured: activeFeatured, search: urlSearch, sizes: activeSizesKey }).length,
          rent: getMockProducts({ category: activeCategory, mode: 'rent', featured: activeFeatured, search: urlSearch, sizes: activeSizesKey }).length,
        })
      })

    return () => {
      countsSeqRef.current += 1
    }
  }, [activeCategory, activeFeatured, urlSearch, activeSizesKey])

  // Close desktop size dropdown on outside click or Escape
  useEffect(() => {
    if (!desktopSizeOpen) return undefined
    const handlePointerDown = (e) => {
      if (sizePopoverRef.current && !sizePopoverRef.current.contains(e.target)) {
        setDesktopSizeOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setDesktopSizeOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [desktopSizeOpen])

  useLayoutEffect(() => {
    if (savedScrollYRef.current !== null && !userScrolledRef.current) {
      const targetY = savedScrollYRef.current
      if (Math.abs((window.scrollY || 0) - targetY) > 2) {
        window.scrollTo({ top: targetY, behavior: 'auto' })
      }
    }
    if (!loading && lockedMinHeight !== null) {
      const raf = requestAnimationFrame(() => {
        setLockedMinHeight(null)
        savedScrollYRef.current = null
      })
      return () => cancelAnimationFrame(raf)
    }
    return undefined
  }, [activeMode, loading, products.length, lockedMinHeight])

  const handleModeSelect = (nextMode) => {
    const normalized = normalizePublicMode(nextMode, { allowAll: true })
    if (normalized === activeMode) return
    const h = gridStageRef.current?.offsetHeight
    if (h && h > 0) {
      setLockedMinHeight(h)
    }
    savedScrollYRef.current = window.scrollY || 0
    userScrolledRef.current = false
    trackModeSelection(normalized, 'collections')
    updateQueryParam('mode', normalized)
  }

  const handleCategorySelect = (slug) => {
    const h = gridStageRef.current?.offsetHeight
    if (h && h > 0) {
      setLockedMinHeight(h)
    }
    savedScrollYRef.current = window.scrollY || 0
    userScrolledRef.current = false
    const next = new URLSearchParams(searchParams)
    next.delete('category')
    if (ACCESSORY_CATEGORY_SLUGS.has(String(slug || '').toLowerCase())) {
      next.delete('sizes')
      setDesktopSizeOpen(false)
      setMobileSizeOpen(false)
    }
    const qs = next.toString() ? `?${next.toString()}` : ''
    if (slug === 'ALL') {
      navigate(`/collections${qs}`, { replace: true, preventScrollReset: true })
    } else {
      navigate(`/collections/${encodeURIComponent(slug)}${qs}`, {
        replace: true,
        preventScrollReset: true,
      })
    }
  }

  const handleSizeToggle = (sizeValue) => {
    const exists = selectedSizes.some((s) => s.toLowerCase() === sizeValue.toLowerCase())
    const nextSizes = exists
      ? selectedSizes.filter((s) => s.toLowerCase() !== sizeValue.toLowerCase())
      : normalizeSizesList([...selectedSizes, sizeValue])
    const h = gridStageRef.current?.offsetHeight
    if (h && h > 0) {
      setLockedMinHeight(h)
    }
    savedScrollYRef.current = window.scrollY || 0
    userScrolledRef.current = false
    updateQueryParam('sizes', nextSizes.join(','))
  }

  const handleClearSizes = () => {
    if (selectedSizes.length === 0) return
    const h = gridStageRef.current?.offsetHeight
    if (h && h > 0) {
      setLockedMinHeight(h)
    }
    savedScrollYRef.current = window.scrollY || 0
    userScrolledRef.current = false
    updateQueryParam('sizes', '')
  }

  const handleClearFilters = () => {
    setSearchInput('')
    setDesktopSizeOpen(false)
    setMobileSizeOpen(false)
    navigate('/collections')
  }

  const matchedCategory = categories.find((c) => c.slug === activeCategory)
  const baseTitle = matchedCategory ? matchedCategory.name : 'All Collections'
  const categorySeoMeta = matchedCategory ? CATEGORY_SEO_META[matchedCategory.slug] : null
  const pageTitle =
    activeMode === 'buy'
      ? `Buy ${baseTitle}`
      : activeMode === 'rent'
        ? `Rent ${baseTitle}`
        : baseTitle
  const seoTitle = matchedCategory
    ? `${pageTitle} — Buy or Rent | ${shopName}`
    : `${pageTitle} — Bridal, Cholis, Gowns & Indo-Western Sarees | ${shopName}`
  const seoDescription = categorySeoMeta
    ? categorySeoMeta.intro
    : `Browse Bridal, Engagement, and Reception outfits including Cholis, Gowns, and Indo-Western Sarees at ${shopName} in ${SHOP_CONFIG.city}.`
  const isFilteredVariant = Boolean(
    urlSearch ||
      activeMode !== 'all' ||
      activeSort !== 'featured' ||
      activeFeatured !== 'ALL' ||
      searchParams.get('category') ||
      selectedSizes.length > 0
  )
  const sizeOptionsList = useMemo(() => {
    const byLower = new Map()
    for (const item of availableSizes) {
      byLower.set(item.value.toLowerCase(), item)
    }
    for (const sel of selectedSizes) {
      if (!byLower.has(sel.toLowerCase())) {
        byLower.set(sel.toLowerCase(), { value: sel, count: 0 })
      }
    }
    const ordered = normalizeSizesList(Array.from(byLower.values()).map((i) => i.value))
    return ordered.map((val) => byLower.get(val.toLowerCase()))
  }, [availableSizes, selectedSizes])
  const showSizeControl = !isAccessoryCategory && sizeOptionsList.length > 0
  const isEmptyCleanCategory = Boolean(
    matchedCategory && !loading && products.length === 0 && selectedSizes.length === 0
  )
  const breadcrumbJsonLd = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Collections', path: '/collections' },
    ...(matchedCategory
      ? [{ name: matchedCategory.name, path: `/collections/${encodeURIComponent(matchedCategory.slug)}` }]
      : []),
  ])
  const hasMore = products.length < totalCount
  const querySignature = `${activeCategory}:${activeMode}:${activeSort}:${urlSearch}:${activeSizesKey}:${activeFeatured}`
  const skeletonCount = Math.min(Math.max(products.length || 8, 4), 12)
  const showVisualCategoryGrid =
    activeCategory === 'ALL' && !urlSearch && activeFeatured === 'ALL' && categories.length > 0
  const waHref = buildWhatsAppHref(
    settings?.whatsapp_number || SHOP_CONFIG.whatsapp || settings?.phone || SHOP_CONFIG.phone,
    matchedCategory
      ? `Hello ${shopName}, I would like to enquire about your ${matchedCategory.name} collection.`
      : `Hello ${shopName}, I would like to enquire about your collections.`
  )

  const renderSearchField = () => (
    <div className="relative min-w-0">
      <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
      <input
        type="search"
        value={searchInput}
        onChange={(e) => setSearchInput(e.target.value)}
        placeholder="Search bridal outfits, cholis, gowns, Indo-Western sarees..."
        aria-label="Search garments and accessories"
        className="w-full pl-10 pr-11 py-2 min-h-[44px] md:min-h-[40px] rounded-lg border border-sand bg-surface text-base md:text-sm text-ink transition-colors hover:border-maroon/40 focus:ring-2 focus:ring-maroon/15 focus:border-maroon focus:outline-none"
      />
      {searchInput && (
        <button
          type="button"
          onClick={() => setSearchInput('')}
          aria-label="Clear search"
          className="btn-interactive absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] md:min-h-[40px] flex items-center justify-center text-ink-muted hover:text-maroon cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  )

  return (
    <div className="pb-10">
      <PublicSeo
        title={seoTitle}
        description={seoDescription}
        canonicalPath={
          categorySlug
            ? `/collections/${encodeURIComponent(categorySlug)}`
            : '/collections'
        }
        noindexFollow={isFilteredVariant || isEmptyCleanCategory}
        jsonLd={[buildBusinessSchema(settings), breadcrumbJsonLd]}
      />

      <CollectionsBanner
        placement={categorySlug ? `category:${categorySlug.toLowerCase()}` : 'collections'}
      />

      {/* Page Heading */}
      <Reveal as="section" immediate className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 sm:pt-10 pb-4 sm:pb-6 text-center space-y-2.5">
        <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-gold-dark">
          {shopName} · Buy or Rent
        </p>
        <h1 className="font-display text-3xl sm:text-5xl font-bold text-ink">
          {pageTitle}
        </h1>
        <OrnamentalDivider />
        {categorySeoMeta?.intro && (
          <p className="text-sm sm:text-base text-ink-muted max-w-2xl mx-auto leading-relaxed pt-1">
            {categorySeoMeta.intro}
          </p>
        )}
        {categorySeoMeta?.guideTo && (
          <div className="pt-1">
            <Link
              to={categorySeoMeta.guideTo}
              className="cta-arrow-group inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-maroon hover:text-maroon-hover min-h-[44px]"
            >
              <span>{categorySeoMeta.guideLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 cta-arrow" />
            </Link>
          </div>
        )}
      </Reveal>

      {/* Visual Category Carousel */}
      {showVisualCategoryGrid && (
        <section
          aria-label="Browse categories"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6 sm:pb-8"
        >
          <CategoryCarousel
            categories={categories}
            ariaLabel="Browse all garment and accessory categories"
            renderHeader={({ navButtons }) => (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold-dark">
                    Explore by Category
                  </p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    {categories.length} {categories.length === 1 ? 'collection' : 'collections'}
                  </p>
                </div>
                {navButtons}
              </div>
            )}
          />
        </section>
      )}

      {/* Mobile Sticky Search Bar Only — other filters scroll naturally */}
      <div className="md:hidden sticky top-[calc(var(--header-h)+env(safe-area-inset-top))] z-30 bg-ivory/95 backdrop-blur-md border-y border-sand shadow-[0_6px_16px_-12px_rgba(42,26,29,0.16)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5">
          {renderSearchField()}
        </div>
      </div>

      {/* Filter Toolbar: scrolls normally on mobile; sticky compact bar preserved on desktop */}
      <div
        id="collections-catalogue"
        className="bg-ivory border-b border-sand md:sticky md:top-[calc(var(--header-h)+env(safe-area-inset-top))] md:z-30 md:bg-ivory/95 md:backdrop-blur-md md:border-y transition-[top] duration-[350ms] ease-[cubic-bezier(.22,.61,.36,1)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 md:gap-3 items-center">
            {/* Category Dropdown */}
            <div className="order-1 md:order-1 md:col-span-5 lg:col-span-4 flex items-center gap-2.5 min-w-0">
              <label
                htmlFor="collections-category-select"
                className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted flex-shrink-0"
              >
                Category
              </label>
              <div className="relative flex-1 min-w-0">
                <select
                  id="collections-category-select"
                  aria-label="Category"
                  value={activeCategory}
                  onChange={(e) => handleCategorySelect(e.target.value)}
                  className="w-full appearance-none pl-3.5 pr-9 py-2 min-h-[44px] md:min-h-[40px] rounded-lg border border-sand bg-surface text-base md:text-sm font-medium text-ink transition-colors hover:border-maroon/40 focus:ring-2 focus:ring-maroon/15 focus:border-maroon focus:outline-none cursor-pointer truncate"
                >
                  <option value="ALL">All Categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
              </div>
            </div>

            {/* Compact Buy / Rent Segmented Control */}
            <div className="order-2 md:order-2 md:col-span-7 lg:col-span-8 flex md:justify-end min-w-0">
              <div
                role="radiogroup"
                aria-label="Filter collections by Buy or Rent"
                className="grid grid-cols-3 w-full md:w-auto p-1 rounded-lg bg-ivory-soft border border-sand"
              >
                {[
                  { value: 'all', label: 'All' },
                  { value: 'buy', label: 'Buy' },
                  { value: 'rent', label: 'Rent' },
                ].map((opt, idx, list) => {
                  const selected = activeMode === opt.value
                  const count =
                    typeof modeCounts[opt.value] === 'number' ? modeCounts[opt.value] : null
                  const handleKeyDown = (e) => {
                    let nextIdx = null
                    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % list.length
                    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + list.length) % list.length
                    else if (e.key === 'Home') nextIdx = 0
                    else if (e.key === 'End') nextIdx = list.length - 1
                    if (nextIdx === null) return
                    e.preventDefault()
                    handleModeSelect(list[nextIdx].value)
                    const radios = e.currentTarget.parentElement?.querySelectorAll('[role="radio"]')
                    radios?.[nextIdx]?.focus?.({ preventScroll: true })
                  }
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => handleModeSelect(opt.value)}
                      onKeyDown={handleKeyDown}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] md:min-h-[34px] rounded-md text-xs font-semibold tracking-wide transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-1 ${
                        selected
                          ? 'bg-maroon text-white'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {count !== null && (
                        <span
                          className={`text-[11px] font-normal tabular-nums ${
                            selected ? 'text-gold-light' : 'text-ink-muted/75'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Desktop Search Input (mobile search is sticky directly above) */}
            <div
              className={`hidden md:block md:order-3 min-w-0 ${
                showSizeControl ? 'md:col-span-4 lg:col-span-5' : 'md:col-span-7 lg:col-span-8'
              }`}
            >
              {renderSearchField()}
            </div>

            {/* Desktop Compact Multi-Select Size Dropdown */}
            {showSizeControl && (
              <div
                ref={sizePopoverRef}
                className="hidden md:block md:order-4 md:col-span-4 lg:col-span-3 relative min-w-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted flex-shrink-0">
                    Size
                  </span>
                  <button
                    type="button"
                    aria-haspopup="true"
                    aria-expanded={desktopSizeOpen}
                    aria-label="Filter by garment size"
                    onClick={() => setDesktopSizeOpen((prev) => !prev)}
                    className={`w-full flex items-center justify-between gap-2 pl-3 pr-2.5 py-2 min-h-[40px] rounded-lg border text-sm font-medium transition-colors cursor-pointer min-w-0 focus:outline-none focus:ring-2 focus:ring-maroon/15 ${
                      selectedSizes.length > 0
                        ? 'border-maroon/50 bg-maroon-light/40 text-maroon font-semibold'
                        : 'border-sand bg-surface text-ink hover:border-maroon/40'
                    }`}
                  >
                    <span className="truncate">
                      {selectedSizes.length === 0
                        ? 'All Sizes'
                        : selectedSizes.length <= 2
                          ? selectedSizes.join(', ')
                          : `${selectedSizes.length} sizes`}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-4 h-4 flex-shrink-0 transition-transform duration-200 ${
                        desktopSizeOpen ? 'rotate-180 text-maroon' : 'text-ink-muted'
                      }`}
                    />
                  </button>
                </div>

                {desktopSizeOpen && (
                  <div
                    role="region"
                    aria-label="Select available sizes"
                    className="absolute right-0 mt-2 w-72 rounded-xl border border-sand bg-surface shadow-xl p-3.5 z-40 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">
                        Select Sizes
                      </span>
                      {selectedSizes.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearSizes}
                          className="text-xs font-semibold text-maroon hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto">
                      {sizeOptionsList.map((opt) => {
                        const checked = selectedSizes.some(
                          (s) => s.toLowerCase() === opt.value.toLowerCase()
                        )
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => handleSizeToggle(opt.value)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                              checked
                                ? 'border-maroon bg-maroon text-ivory font-semibold shadow-xs'
                                : 'border-sand bg-ivory-soft/50 text-ink hover:border-maroon/45 hover:text-maroon'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 flex-shrink-0" />}
                            <span>{opt.value}</span>
                            {typeof opt.count === 'number' && (
                              <span
                                className={`text-[10px] tabular-nums ${
                                  checked ? 'text-gold-light' : 'text-ink-muted'
                                }`}
                              >
                                {opt.count}
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>

                    <div className="pt-2 border-t border-sand/70 flex items-center justify-between text-[11px] text-ink-muted">
                      <span>Matches any selected size</span>
                      <button
                        type="button"
                        onClick={() => setDesktopSizeOpen(false)}
                        className="font-semibold text-maroon hover:underline cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mobile Expandable Size Filter Section */}
            {showSizeControl && (
              <div className="order-4 md:hidden">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-expanded={mobileSizeOpen}
                    aria-controls="mobile-size-filter-panel"
                    onClick={() => setMobileSizeOpen((prev) => !prev)}
                    className={`flex-1 flex items-center justify-between px-3.5 py-2 min-h-[44px] rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                      selectedSizes.length > 0
                        ? 'border-maroon/50 bg-maroon-light/40 text-maroon font-semibold'
                        : 'border-sand bg-surface text-ink'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <SlidersHorizontal className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">
                        {selectedSizes.length === 0
                          ? 'Filter by Size'
                          : `Size: ${selectedSizes.join(', ')}`}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-4 h-4 flex-shrink-0 transition-transform duration-200 ${
                        mobileSizeOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {selectedSizes.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSizes}
                      className="px-3 min-h-[44px] text-xs font-semibold text-maroon hover:underline cursor-pointer flex-shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {mobileSizeOpen && (
                  <div
                    id="mobile-size-filter-panel"
                    className="mt-2 p-3 rounded-xl border border-sand bg-surface space-y-2"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted">
                      Available Sizes
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {sizeOptionsList.map((opt) => {
                        const checked = selectedSizes.some(
                          (s) => s.toLowerCase() === opt.value.toLowerCase()
                        )
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={checked}
                            onClick={() => handleSizeToggle(opt.value)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              checked
                                ? 'border-maroon bg-maroon text-ivory shadow-xs'
                                : 'border-sand bg-ivory-soft/60 text-ink hover:border-maroon/45'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3 flex-shrink-0" />}
                            <span>{opt.value}</span>
                            {typeof opt.count === 'number' && (
                              <span
                                className={`text-[10px] tabular-nums ${
                                  checked ? 'text-gold-light' : 'text-ink-muted'
                                }`}
                              >
                                ({opt.count})
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sort Dropdown & Product Count */}
            <div
              className={`order-5 md:order-5 flex items-center justify-between md:justify-end gap-3 min-w-0 ${
                showSizeControl ? 'md:col-span-4 lg:col-span-4' : 'md:col-span-5 lg:col-span-4'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <label
                  htmlFor="collections-sort-select"
                  className="text-[11px] font-bold uppercase tracking-[0.16em] text-ink-muted flex-shrink-0"
                >
                  Sort
                </label>
                <div className="relative">
                  <select
                    id="collections-sort-select"
                    aria-label="Sort products"
                    value={activeSort}
                    onChange={(e) => updateQueryParam('sort', e.target.value)}
                    className="appearance-none pl-3 pr-8 py-2 min-h-[44px] md:min-h-[40px] rounded-lg border border-sand bg-surface text-base md:text-sm font-medium text-ink transition-colors hover:border-maroon/40 focus:ring-2 focus:ring-maroon/15 focus:border-maroon focus:outline-none cursor-pointer"
                  >
                    <option value="featured">Curated Order</option>
                    <option value="newest">Latest</option>
                    <option value="name_asc">A to Z</option>
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="w-4 h-4 text-ink-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                </div>
              </div>

              <span className="text-xs font-medium text-ink-muted whitespace-nowrap tabular-nums">
                {loading ? 'Loading...' : `${totalCount} ${totalCount === 1 ? 'piece' : 'pieces'}`}
              </span>
            </div>
          </div>

          {/* Active Size & Filter Chips */}
          {(selectedSizes.length > 0 || urlSearch || activeMode !== 'all') && (
            <div className="mt-2.5 pt-2.5 border-t border-sand/60 flex flex-wrap items-center gap-1.5">
              {selectedSizes.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => handleSizeToggle(sz)}
                  aria-label={`Remove size filter ${sz}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] rounded-full bg-maroon-light text-maroon border border-maroon-border text-xs font-semibold hover:bg-maroon/15 transition-colors cursor-pointer"
                >
                  <span>Size: {sz}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-xs font-semibold text-ink-muted hover:text-maroon underline underline-offset-2 px-2 py-1 min-h-[30px] cursor-pointer"
              >
                Clear all
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Results Grid (measured min-height prevents layout collapse while filtering) */}
      <div
        ref={gridStageRef}
        aria-busy={loading}
        style={lockedMinHeight ? { minHeight: `${Math.max(460, lockedMinHeight)}px` } : undefined}
        className="mode-grid-stage max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 min-h-[460px]"
      >
        {loading ? (
          <div
            key={`skel-${querySignature}`}
            className="collections-grid-enter grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6"
          >
            {Array.from({ length: skeletonCount }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-sand bg-surface overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/5] bg-ivory-soft" />
                <div className="p-4 space-y-2">
                  <div className="h-3 w-1/3 bg-ivory-soft rounded" />
                  <div className="h-5 w-3/4 bg-ivory-soft rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="collections-grid-enter max-w-lg mx-auto bg-ivory-soft border border-maroon/40 text-ink p-6 rounded-2xl text-center space-y-4">
            <AlertCircle className="w-8 h-8 mx-auto text-maroon" />
            <p className="text-sm font-medium">{error}</p>
            <button
              type="button"
              onClick={() => fetchProductsPage(1, false, { forceRevalidate: true })}
              className="btn-interactive inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-surface border border-sand hover:bg-ivory text-ink font-semibold text-sm cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="collections-grid-enter max-w-lg mx-auto bg-surface border border-sand rounded-2xl p-8 sm:p-10 text-center space-y-4 shadow-xs">
            {matchedCategory ? (
              <div className="w-16 h-16 rounded-full overflow-hidden border border-gold/40 mx-auto shadow-xs">
                <CategoryTileIcon slug={matchedCategory.slug} name={matchedCategory.name} />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-full bg-maroon-light text-maroon flex items-center justify-center mx-auto">
                <Shirt className="w-6 h-6" />
              </div>
            )}
            <h2 className="font-display text-2xl font-bold text-ink">
              {!urlSearch && activeMode === 'all' && activeFeatured === 'ALL' && selectedSizes.length === 0
                ? matchedCategory
                  ? `${matchedCategory.name} Collection Arriving Soon`
                  : 'No products available at the moment.'
                : 'No matching pieces'}
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              {!urlSearch && activeMode === 'all' && activeFeatured === 'ALL' && selectedSizes.length === 0
                ? matchedCategory
                  ? `Our curated ${matchedCategory.name} pieces are being photographed and added to our showcase. Visit our showroom or reach out for personal styling.`
                  : 'Genuine pieces are being photographed and added to our showcase. Visit our showroom or reach out directly for styling enquiries.'
                : 'Try switching mode or clearing your filters to explore available pieces to buy or rent.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleClearFilters}
                className="btn-interactive inline-flex items-center justify-center px-5 py-2.5 min-h-[44px] rounded-xl bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold cursor-pointer"
              >
                View All Collections
              </button>
              {waHref && matchedCategory && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink text-sm font-semibold"
                >
                  <MessageCircle className="w-4 h-4 text-maroon" />
                  <span>Enquire on WhatsApp</span>
                </a>
              )}
            </div>
          </div>
        ) : (
          <div key={`res-${querySignature}`} className="collections-grid-enter space-y-10">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
              {products.map((product, idx) => (
                <PublicProductCard
                  key={`${activeMode}-${product.id}`}
                  product={product}
                  activeMode={activeMode}
                  showPrices={showPrices}
                  staggerIndex={idx}
                />
              ))}
            </div>

            {hasMore && (
              <div className="text-center space-y-3">
                {loadMoreError && (
                  <div
                    role="alert"
                    className="max-w-md mx-auto bg-ivory-soft border border-maroon/40 text-ink px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs sm:text-sm"
                  >
                    <span className="text-left font-medium">{loadMoreError}</span>
                    <button
                      type="button"
                      onClick={() => fetchProductsPage(page + 1, true)}
                      disabled={loadingMore}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-sand hover:bg-ivory text-ink font-semibold flex-shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  </div>
                )}
                {!loadMoreError && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchProductsPage(page + 1, true)}
                    className="btn-interactive inline-flex items-center justify-center gap-2 px-7 py-3 min-h-[44px] rounded-full border border-maroon text-maroon hover:bg-maroon hover:text-white font-semibold text-sm disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore ? 'Loading more...' : `Load more (${totalCount - products.length} left)`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
