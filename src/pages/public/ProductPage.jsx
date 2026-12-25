import React, { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Phone,
  PhoneCall,
  Share2,
  Check,
  X,
  Expand,
  AlertCircle,
  RefreshCw,
  ShoppingBag,
  Ruler,
  ChevronDown,
} from 'lucide-react'
import {
  publicApi,
  buildWhatsAppHref,
  buildCallHref,
  isNewArrival,
  subscribeVisibilityRevalidate,
  recordRecentlyViewedProduct,
  getRecentlyViewedProducts,
} from '../../lib/publicApi'
import { ApiError, formatErrorMessage } from '../../lib/httpClient'
import { imageUrl } from '../../lib/imageUrl'
import { buildBreadcrumbSchema, buildProductSchema } from '../../lib/schema'
import { trackModeSelection, trackPhoneClick, trackProductEnquiry, trackWhatsAppClick } from '../../lib/analytics'
import { useAnimatedPresence } from '../../lib/motion'
import { usePublicSite } from '../../components/public/PublicLayout'
import ModeSwitch, { StaticModeBadge } from '../../components/public/ModeSwitch'
import PublicPrice from '../../components/public/PublicPrice'
import OptimizedImage from '../../components/public/OptimizedImage'
import ProductPlaceholder from '../../components/public/ProductPlaceholder'
import RecommendationRow from '../../components/public/RecommendationRow'
import CallbackModal from '../../components/public/CallbackModal'
import BuyNowModal from '../../components/public/BuyNowModal'
import SizeGuideModal from '../../components/public/SizeGuideModal'
import OrnamentalDivider from '../../components/public/OrnamentalDivider'
import PublicSeo from '../../components/public/PublicSeo'
import Reveal from '../../components/public/Reveal'
import { SHOP_CONFIG } from '../../config/shop'
import { getMockProductBySlug } from '../../config/mockShowcase'

function LightboxModal({ open, photos, activeIndex, onChangeIndex, onClose, productName }) {
  const closeBtnRef = useRef(null)
  const touchStartX = useRef(null)
  const { shouldRender, isVisible } = useAnimatedPresence(open, 240)

  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement
    closeBtnRef.current?.focus()

    const handleKey = (e) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft' && photos.length > 1) {
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length)
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        onChangeIndex((activeIndex + 1) % photos.length)
      }
    }

    document.addEventListener('keydown', handleKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
      prevFocus?.focus?.()
    }
  }, [open, activeIndex, photos.length, onChangeIndex, onClose])

  if (!shouldRender || photos.length === 0) return null
  const current = photos[activeIndex] || photos[0]

  return (
    <div
      className={`overlay-backdrop fixed inset-0 z-50 bg-ink/95 flex items-center justify-center p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] ${
        isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={`${productName} image viewer`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        const endX = e.changedTouches[0]?.clientX
        if (touchStartX.current !== null && endX !== undefined && photos.length > 1) {
          const delta = endX - touchStartX.current
          if (delta > 50) onChangeIndex((activeIndex - 1 + photos.length) % photos.length)
          else if (delta < -50) onChangeIndex((activeIndex + 1) % photos.length)
        }
        touchStartX.current = null
      }}
    >
      <button
        ref={closeBtnRef}
        type="button"
        onClick={onClose}
        aria-label="Close full screen gallery"
        className="btn-interactive absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-10 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
      >
        <X className="w-6 h-6" />
      </button>

      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex - 1 + photos.length) % photos.length)}
            aria-label="Previous image"
            className="btn-interactive absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={() => onChangeIndex((activeIndex + 1) % photos.length)}
            aria-label="Next image"
            className="btn-interactive absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      <div
        className={`overlay-panel max-w-4xl max-h-[88dvh] w-full flex flex-col items-center justify-center gap-3 ${
          isVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.97]'
        }`}
      >
        <img
          src={imageUrl(current.url, 1200)}
          alt={current.alt_text || productName}
          className="max-h-[76dvh] w-auto max-w-full object-contain rounded-xl shadow-2xl"
        />
        {photos.length > 1 && (
          <span className="text-xs font-medium text-ivory/80">
            {activeIndex + 1} / {photos.length}
          </span>
        )}
      </div>
    </div>
  )
}

export default function ProductPage() {
  const { slug } = useParams()
  const { settings } = usePublicSite()

  const initialCache = publicApi.getCachedProductBySlug(slug)
  const [product, setProduct] = useState(() => initialCache?.data?.product ?? null)
  const [relatedProducts, setRelatedProducts] = useState(
    () => initialCache?.data?.relatedProducts || []
  )
  const [completeTheLook, setCompleteTheLook] = useState(
    () => initialCache?.data?.completeTheLook || []
  )
  const [recentlyViewed, setRecentlyViewed] = useState(() => getRecentlyViewedProducts(slug))
  const [loading, setLoading] = useState(() => !initialCache)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState(null)

  const [selectedMode, setSelectedMode] = useState('buy')
  const [activePhotoIdx, setActivePhotoIdx] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [callbackOpen, setCallbackOpen] = useState(false)
  const [selectedSize, setSelectedSize] = useState('')
  const [sizeError, setSizeError] = useState('')
  const [unavailableHintSize, setUnavailableHintSize] = useState('')
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false)
  const [buyNowOpen, setBuyNowOpen] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [shareError, setShareError] = useState(null)

  const touchStartX = useRef(null)
  const panelStageRef = useRef(null)
  const sizeSelectorRef = useRef(null)
  const savedScrollYRef = useRef(null)
  const userScrolledRef = useRef(false)
  const reqSeqRef = useRef(0)

  const loadProduct = useCallback(
    async ({ forceRevalidate = false } = {}) => {
      const seq = ++reqSeqRef.current
      const cached = publicApi.getCachedProductBySlug(slug)

      if (cached && !forceRevalidate) {
        setProduct(cached.data.product)
        setRelatedProducts(cached.data.relatedProducts || [])
        setCompleteTheLook(cached.data.completeTheLook || [])
        recordRecentlyViewedProduct(cached.data.product)
        setRecentlyViewed(getRecentlyViewedProducts(cached.data.product?.slug))
        setLoading(false)
        setError(null)
        setNotFound(false)
        if (cached.isFresh) return
      } else if (!cached && !forceRevalidate) {
        setLoading(true)
        setError(null)
        setNotFound(false)
      }

      try {
        const res = await publicApi.getProductBySlug(slug, { forceRevalidate })
        if (reqSeqRef.current !== seq) return
        setProduct(res.product)
        setRelatedProducts(res.relatedProducts || [])
        setCompleteTheLook(res.completeTheLook || [])
        recordRecentlyViewedProduct(res.product)
        setRecentlyViewed(getRecentlyViewedProducts(res.product?.slug))
        setError(null)
        setNotFound(false)
        setLoading(false)
      } catch (err) {
        if (reqSeqRef.current !== seq) return
        const mockRes = getMockProductBySlug(slug)
        if (mockRes) {
          setProduct(mockRes.product)
          setRelatedProducts(mockRes.relatedProducts || [])
          setCompleteTheLook(mockRes.completeTheLook || [])
          recordRecentlyViewedProduct(mockRes.product)
          setRecentlyViewed(getRecentlyViewedProducts(mockRes.product?.slug))
          setError(null)
          setNotFound(false)
          setLoading(false)
          return
        }
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true)
          setLoading(false)
        } else if (!cached || forceRevalidate) {
          setError(formatErrorMessage(err, 'Unable to load garment details.'))
          setLoading(false)
        }
      }
    },
    [slug]
  )

  useEffect(() => {
    setActivePhotoIdx(0)
    setSelectedMode('buy')
    setSelectedSize('')
    setSizeError('')
    setUnavailableHintSize('')
    setBuyNowOpen(false)
    loadProduct()
    return () => {
      reqSeqRef.current += 1
    }
  }, [loadProduct])

  useEffect(() => {
    return subscribeVisibilityRevalidate(() => {
      loadProduct({ forceRevalidate: true })
    })
  }, [loadProduct])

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

  useLayoutEffect(() => {
    if (savedScrollYRef.current !== null && !userScrolledRef.current) {
      const targetY = savedScrollYRef.current
      if (Math.abs((window.scrollY || 0) - targetY) > 2) {
        window.scrollTo({ top: targetY, behavior: 'auto' })
      }
      savedScrollYRef.current = null
    }
  }, [selectedMode])

  const sizeOptions = Array.isArray(product?.size_options) && product.size_options.length > 0
    ? product.size_options
    : Array.isArray(product?.available_sizes) && product.available_sizes.length > 0
      ? product.available_sizes.map((sz) => ({ size: sz, available: true }))
      : product?.size
        ? [{ size: product.size, available: true }]
        : []

  const hasAnyAvailableSize = sizeOptions.some((opt) => opt.available)
  const selectedSizeValid =
    sizeOptions.length === 0
      ? true
      : sizeOptions.some((opt) => opt.size === selectedSize && opt.available)

  useEffect(() => {
    if (selectedSize && !sizeOptions.some((opt) => opt.size === selectedSize && opt.available)) {
      setSelectedSize('')
    }
  }, [selectedSize, sizeOptions])

  const buyRawNum =
    product?.prices?.buy !== null && product?.prices?.buy !== undefined && Number(product.prices.buy) > 0
      ? Number(product.prices.buy)
      : 0
  const buyDiscountNum =
    product?.prices?.buy_discount !== null &&
    product?.prices?.buy_discount !== undefined &&
    Number(product.prices.buy_discount) > 0 &&
    Number(product.prices.buy_discount) < buyRawNum
      ? Number(product.prices.buy_discount)
      : 0
  const buyUnitPrice = Math.max(0, buyRawNum - buyDiscountNum)

  const shopName = settings?.shop_name || SHOP_CONFIG.name

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div className="lg:col-span-6 aspect-[4/5] rounded-2xl bg-ivory-soft" />
          <div className="lg:col-span-6 space-y-4 py-4">
            <div className="h-4 w-28 bg-ivory-soft rounded" />
            <div className="h-10 w-3/4 bg-ivory-soft rounded" />
            <div className="h-24 w-full bg-ivory-soft rounded-xl" />
            <div className="h-12 w-full bg-ivory-soft rounded-xl" />
          </div>
        </div>
      </div>
    )
  }

  if (notFound) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-5">
        <PublicSeo title={`Garment Not Found | ${shopName}`} noindex />
        <OrnamentalDivider />
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">
          Garment Not Available
        </h1>
        <p className="text-sm text-ink-muted">
          This piece may have been archived or removed from our current showcase. Explore our available collections instead.
        </p>
        <Link
          to="/collections"
          className="inline-flex items-center justify-center px-6 py-3 min-h-[44px] rounded-full bg-maroon hover:bg-maroon-hover text-white text-sm font-semibold"
        >
          Browse Collections
        </Link>
      </div>
    )
  }

  if (error || !product) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-ivory-soft border border-maroon/40 text-ink p-6 rounded-2xl text-center space-y-4">
          <AlertCircle className="w-8 h-8 mx-auto text-maroon" />
          <p className="text-sm font-medium">{error || 'Unable to load product.'}</p>
          <button
            type="button"
            onClick={() => loadProduct({ forceRevalidate: true })}
            className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-xl bg-surface border border-sand hover:bg-ivory text-ink font-semibold text-sm cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Retry
          </button>
        </div>
      </div>
    )
  }

  const gallery =
    Array.isArray(product.photos) && product.photos.length > 0
      ? product.photos
      : product.cover_url
        ? [{ id: 'cover', url: product.cover_url, alt_text: product.name }]
        : []
  const currentPhoto = gallery[activePhotoIdx] || gallery[0] || null
  const pageUrl =
    typeof window !== 'undefined'
      ? window.location.href
      : `/product/${encodeURIComponent(product.slug)}`

  const rawModes =
    Array.isArray(product.modes) && product.modes.length > 0
      ? product.modes
      : product.listing_type === 'sale'
        ? ['buy']
        : product.listing_type === 'rent'
          ? ['rent']
          : ['buy', 'rent']

  // Sold-out pieces hide Rent panel; Buy panel stays with "Sold out - ask us for similar"
  const availableModes = product.is_sold_out
    ? rawModes.filter((m) => m !== 'rent')
    : rawModes

  const activeMode = availableModes.length === 1
    ? availableModes[0]
    : availableModes.includes(selectedMode)
      ? selectedMode
      : availableModes[0] || 'buy'

  const handleModeChange = (nextMode) => {
    if (nextMode !== 'buy' && nextMode !== 'rent') return
    if (!availableModes.includes(nextMode)) return
    savedScrollYRef.current = window.scrollY || 0
    userScrolledRef.current = false
    setSelectedMode(nextMode)
    setSizeError('')
    trackModeSelection(nextMode, `product_${product?.slug || ''}`)
  }

  const handlePurchaseAction = (mode) => {
    if (sizeOptions.length > 0 && !selectedSizeValid) {
      setSizeError(
        hasAnyAvailableSize
          ? 'Please select your size.'
          : 'This piece is currently unavailable in all sizes.'
      )
      const el = sizeSelectorRef.current
      if (el) {
        const rect = el.getBoundingClientRect()
        if (rect.top < 72 || rect.bottom > window.innerHeight - 24) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
      return
    }
    setSizeError('')
    if (mode === 'buy' && !product?.is_mock_demo) {
      setBuyNowOpen(true)
    } else {
      setCallbackOpen(true)
    }
  }

  const showPrices = product?.is_mock_demo ? false : Boolean(settings?.show_prices_publicly)
  const waText = product.is_sold_out
    ? `Hi ${shopName}, I noticed ${product.name} is sold out and would like similar options ${pageUrl}`
    : `Hi ${shopName}, I'd like to ${activeMode} ${product.name} ${pageUrl}`
  const waHref = buildWhatsAppHref(
    settings?.whatsapp_number || SHOP_CONFIG.whatsapp || settings?.phone || SHOP_CONFIG.phone,
    waText
  )
  const callHref = buildCallHref(settings?.phone || SHOP_CONFIG.phone)

  const handleShare = async () => {
    setShareError(null)
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${product.name} | ${shopName}`,
          text: `Take a look at ${product.name} from ${shopName}`,
          url: window.location.href,
        })
        return
      } catch (err) {
        if (err?.name === 'AbortError') return
        // Fall back to clipboard copy on share failure
      }
    }
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard unavailable')
      }
      await navigator.clipboard.writeText(window.location.href)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2500)
    } catch {
      setShareError('Unable to copy automatically. Copy the page link from your browser address bar.')
      setTimeout(() => setShareError(null), 5000)
    }
  }

  const listingText = product.is_sold_out
    ? 'Sold out'
    : activeMode === 'rent'
      ? 'Available on rent'
      : 'Available to buy'

  const modeSummaryForSeo =
    rawModes.length > 1
      ? 'Available to buy or rent'
      : rawModes[0] === 'rent'
        ? 'Available on rent'
        : 'Available to buy'

  const jsonImages = gallery.map((g) => imageUrl(g.url, 1200)).filter(Boolean)

  const productJsonLd = buildProductSchema({
    product,
    images: jsonImages,
    shopName,
    showPrices,
  })
  const breadcrumbJsonLd = buildBreadcrumbSchema([
    { name: 'Home', path: '/' },
    { name: 'Collections', path: '/collections' },
    ...(product.category && product.category_slug
      ? [{ name: product.category, path: `/collections/${encodeURIComponent(product.category_slug)}` }]
      : []),
    { name: product.name, path: `/product/${encodeURIComponent(product.slug)}` },
  ])

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-12 space-y-12 sm:space-y-16">
      <PublicSeo
        title={`${product.name}${product.category ? ` — ${product.category}` : ''} | ${shopName}`}
        description={
          product.description ||
          `${product.name}${product.category ? ` in ${product.category}` : ''} — ${modeSummaryForSeo} at ${shopName}.`
        }
        canonicalPath={`/product/${encodeURIComponent(product.slug)}`}
        image={currentPhoto?.url ? imageUrl(currentPhoto.url, 1200) : undefined}
        ogType="product"
        jsonLd={[productJsonLd, breadcrumbJsonLd]}
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs sm:text-sm text-ink-muted flex items-center gap-1 overflow-x-auto no-scrollbar whitespace-nowrap">
        <Link to="/" className="hover:text-maroon min-h-[44px] inline-flex items-center px-1.5 rounded-lg">
          Home
        </Link>
        <span aria-hidden="true">/</span>
        <Link to="/collections" className="hover:text-maroon min-h-[44px] inline-flex items-center px-1.5 rounded-lg">
          Collections
        </Link>
        {product.category && product.category_slug && (
          <>
            <span aria-hidden="true">/</span>
            <Link
              to={`/collections/${encodeURIComponent(product.category_slug)}`}
              className="hover:text-maroon min-h-[44px] inline-flex items-center px-1.5 rounded-lg"
            >
              {product.category}
            </Link>
          </>
        )}
        <span aria-hidden="true">/</span>
        <span className="text-ink font-medium truncate px-1">{product.name}</span>
      </nav>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Gallery */}
        <div className="lg:col-span-6 space-y-3">
          <div
            className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden border border-sand bg-ivory-soft shadow-sm"
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null
            }}
            onTouchEnd={(e) => {
              const endX = e.changedTouches[0]?.clientX
              if (touchStartX.current !== null && endX !== undefined && gallery.length > 1) {
                const delta = endX - touchStartX.current
                if (delta > 50) {
                  setActivePhotoIdx((prev) => (prev - 1 + gallery.length) % gallery.length)
                } else if (delta < -50) {
                  setActivePhotoIdx((prev) => (prev + 1) % gallery.length)
                }
              }
              touchStartX.current = null
            }}
          >
            {currentPhoto ? (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Open full-screen photo viewer"
                className="block w-full h-full cursor-zoom-in"
              >
                <OptimizedImage
                  src={currentPhoto.url}
                  alt={
                    currentPhoto.alt_text ||
                    `${product.name}${product.category ? ` — ${product.category}` : ''} at ${shopName}`
                  }
                  priority
                  className="w-full h-full object-cover"
                  fallback={
                    <ProductPlaceholder
                      name={product.name}
                      category={product.category}
                      variant="detail"
                    />
                  }
                />
              </button>
            ) : (
              <ProductPlaceholder
                name={product.name}
                category={product.category}
                variant="detail"
              />
            )}

            {currentPhoto && (
              <button
                type="button"
                onClick={() => setLightboxOpen(true)}
                aria-label="Enlarge photo"
                className="absolute bottom-3 right-3 w-11 h-11 rounded-full bg-surface/90 hover:bg-surface text-ink border border-sand flex items-center justify-center shadow cursor-pointer"
              >
                <Expand className="w-4 h-4" />
              </button>
            )}

            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActivePhotoIdx((prev) => (prev - 1 + gallery.length) % gallery.length)
                  }
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-surface/90 hover:bg-surface text-ink border border-sand flex items-center justify-center shadow cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setActivePhotoIdx((prev) => (prev + 1) % gallery.length)}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-surface/90 hover:bg-surface text-ink border border-sand flex items-center justify-center shadow cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {gallery.map((ph, idx) => (
                <button
                  key={ph.id || idx}
                  type="button"
                  onClick={() => setActivePhotoIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                  aria-current={idx === activePhotoIdx}
                  className={`relative w-16 h-20 rounded-xl overflow-hidden border-2 flex-shrink-0 cursor-pointer transition-[opacity,border-color,box-shadow] duration-200 ${
                    idx === activePhotoIdx
                      ? 'border-maroon ring-2 ring-maroon/20'
                      : 'border-sand opacity-75 hover:opacity-100'
                  }`}
                >
                  <OptimizedImage
                    src={ph.url}
                    alt={ph.alt_text || `${product.name} view ${idx + 1}`}
                    width={320}
                    widths={[320]}
                    sizes="80px"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details & Enquiry Actions */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {product.category && product.category_slug && (
                <Link
                  to={`/collections/${encodeURIComponent(product.category_slug)}`}
                  className="text-xs font-semibold text-gold-dark hover:text-maroon transition-colors inline-flex items-center px-1 -ml-1 rounded-lg"
                >
                  {product.category}
                </Link>
              )}
              {isNewArrival(product.published_at, 14) && (
                <span className="px-2.5 py-0.5 rounded-full bg-gold-light text-ink border border-gold/50 text-[11px] font-semibold">
                  New
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-maroon-light text-maroon border border-maroon-border text-xs font-medium">
                {listingText}
              </span>
            </div>

            <h1 className="font-sans text-2xl sm:text-3xl font-semibold text-ink tracking-tight leading-snug">
              {product.name}
            </h1>
          </div>

          {/* Mode Switch or Static Mode Badge & Buy / Rent Panel */}
          {product.is_sold_out ? (
            <div className="rounded-2xl border border-maroon-border bg-ivory-soft p-4 sm:p-5 space-y-4">
              <div className="inline-flex items-center px-3 py-1 rounded-full bg-ink text-ivory text-xs font-bold uppercase tracking-wider">
                Sold out - ask us for similar
              </div>
              <p className="text-sm text-ink-muted">
                This piece is currently sold out. Reach out to ask about similar bespoke designs in your size.
              </p>
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCallbackOpen(true)}
                  className="btn-interactive w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[48px] rounded-xl bg-maroon hover:bg-maroon-hover text-white font-semibold text-sm sm:text-base shadow-sm cursor-pointer"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Ask us for similar</span>
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-maroon text-maroon bg-maroon-light hover:bg-maroon hover:text-white font-semibold text-sm"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp Us</span>
                    </a>
                  )}
                  {callHref && (
                    <a
                      href={callHref}
                      className={`btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-sand bg-surface hover:bg-ivory-soft text-ink font-semibold text-sm ${
                        waHref ? '' : 'sm:col-span-2'
                      }`}
                    >
                      <Phone className="w-4 h-4 text-maroon" />
                      <span>Call Showroom</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div ref={panelStageRef} className="space-y-4 [overflow-anchor:auto]">
              {availableModes.length > 1 ? (
                <ModeSwitch
                  value={activeMode}
                  onChange={handleModeChange}
                  size="md"
                  label="Select Buy or Rent"
                />
              ) : (
                <StaticModeBadge mode={activeMode} />
              )}

              <div className="accordion-grid is-open">
                <div className="accordion-grid-inner">
                  <div
                    key={activeMode}
                    className="mode-panel-swap rounded-2xl border border-sand bg-surface p-4 sm:p-5 space-y-4 shadow-xs min-h-[210px]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                          activeMode === 'rent'
                            ? 'bg-maroon-light text-maroon border border-maroon-border'
                            : 'bg-gold text-ink'
                        }`}
                      >
                        {activeMode === 'rent' ? 'Available on rent' : 'Available to buy'}
                      </span>
                    </div>

                    <PublicPrice
                      showPrices={showPrices}
                      prices={product.prices}
                      mode={activeMode}
                      variant="panel"
                    />

                    {/* Interactive Size Selector (shared across Buy & Rent) */}
                    {sizeOptions.length > 0 && (
                      <div
                        ref={sizeSelectorRef}
                        className={`space-y-2.5 pt-1 rounded-xl transition-colors ${
                          sizeError
                            ? 'border border-maroon/50 bg-ivory-soft p-3 -mx-1'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-bold uppercase tracking-wider ${
                                sizeError ? 'text-maroon' : 'text-ink-muted'
                              }`}
                            >
                              Select Size
                            </span>
                            {selectedSizeValid ? (
                              <span className="text-xs font-semibold text-maroon">
                                · {selectedSize}
                              </span>
                            ) : (
                              <span className="text-xs text-ink-muted">
                                {hasAnyAvailableSize
                                  ? '· Choose an available size'
                                  : '· Currently unavailable'}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSizeGuideOpen(true)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-maroon hover:underline cursor-pointer"
                          >
                            <Ruler className="w-3.5 h-3.5" />
                            <span>Size Guide</span>
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Select garment size">
                          {sizeOptions.map((opt) => {
                            const isSelected = selectedSize === opt.size && opt.available
                            return (
                              <button
                                key={opt.size}
                                type="button"
                                role="radio"
                                aria-checked={isSelected}
                                disabled={!opt.available}
                                onClick={() => {
                                  if (opt.available) {
                                    setSelectedSize(opt.size)
                                    setSizeError('')
                                    setUnavailableHintSize('')
                                  }
                                }}
                                title={opt.available ? `Select size ${opt.size}` : `${opt.size} is unavailable`}
                                className={`min-w-[48px] px-3.5 py-2 min-h-[42px] rounded-xl border text-xs sm:text-sm font-semibold transition-all ${
                                  !opt.available
                                    ? 'border-sand/70 bg-ivory-soft/70 text-ink-muted/60 line-through cursor-not-allowed opacity-60'
                                    : isSelected
                                      ? 'border-maroon bg-maroon text-white shadow-xs cursor-pointer'
                                      : sizeError
                                        ? 'border-maroon/50 bg-surface text-ink hover:border-maroon hover:text-maroon cursor-pointer'
                                        : 'border-sand bg-surface text-ink hover:border-maroon hover:text-maroon cursor-pointer'
                                }`}
                              >
                                {opt.size}
                              </button>
                            )
                          })}
                        </div>
                        {sizeError && (
                          <p
                            role="alert"
                            className="text-xs font-semibold text-maroon flex items-center gap-1.5 pt-0.5"
                          >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{sizeError}</span>
                          </p>
                        )}
                        {sizeOptions.some((o) => !o.available) && hasAnyAvailableSize && (
                          <div className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span>
                              {unavailableHintSize
                                ? `Size ${unavailableHintSize} is unavailable. Available alternatives:`
                                : 'Available alternatives:'}
                            </span>
                            {sizeOptions
                              .filter((o) => o.available)
                              .map((o) => (
                                <button
                                  key={`alt-${o.size}`}
                                  type="button"
                                  onClick={() => {
                                    setSelectedSize(o.size)
                                    setSizeError('')
                                    setUnavailableHintSize('')
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-ivory-soft border border-sand hover:border-maroon text-ink font-semibold cursor-pointer"
                                >
                                  {o.size}
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {activeMode === 'buy' ? (
                      <>
                        {/* Primary CTA: Buy Now / Enquire to Buy */}
                        <button
                          type="button"
                          aria-disabled={!selectedSizeValid}
                          onClick={() => handlePurchaseAction('buy')}
                          className={`btn-interactive w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 min-h-[48px] rounded-xl font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer ${
                            selectedSizeValid
                              ? 'bg-maroon hover:bg-maroon-hover text-white'
                              : 'bg-maroon/40 text-white/85'
                          }`}
                        >
                          <ShoppingBag className="w-5 h-5" />
                          <span>{product?.is_mock_demo ? 'Enquire to Buy' : 'Buy Now'}</span>
                        </button>

                        {/* Secondary CTA: WhatsApp & Call Showroom */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => trackWhatsAppClick('product_page', `${product.slug}:${activeMode}`)}
                              className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-maroon text-maroon bg-maroon-light hover:bg-maroon hover:text-white font-semibold text-sm"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          {callHref && (
                            <a
                              href={callHref}
                              onClick={() => trackPhoneClick(`product_${product.slug}`)}
                              className={`btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink font-semibold text-sm ${
                                waHref ? '' : 'sm:col-span-2'
                              }`}
                            >
                              <Phone className="w-4 h-4 text-maroon" />
                              <span>Call Showroom</span>
                            </a>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Primary Rent CTA (always visible) */}
                        <button
                          type="button"
                          aria-disabled={!selectedSizeValid}
                          onClick={() => handlePurchaseAction('rent')}
                          className={`btn-interactive w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 min-h-[48px] rounded-xl font-semibold text-sm sm:text-base shadow-sm transition-colors cursor-pointer ${
                            selectedSizeValid
                              ? 'bg-maroon hover:bg-maroon-hover text-white'
                              : 'bg-maroon/40 text-white/85'
                          }`}
                        >
                          <PhoneCall className="w-5 h-5" />
                          <span>Enquire to rent</span>
                        </button>

                        {/* WhatsApp & Callback / Call Actions */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {waHref && (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => trackWhatsAppClick('product_page', `${product.slug}:${activeMode}`)}
                              className="btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-maroon text-maroon bg-maroon-light hover:bg-maroon hover:text-white font-semibold text-sm"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>Enquire on WhatsApp</span>
                            </a>
                          )}

                          {callHref ? (
                            <a
                              href={callHref}
                              onClick={() => trackPhoneClick(`product_${product.slug}`)}
                              className={`btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink font-semibold text-sm ${
                                waHref ? '' : 'sm:col-span-2'
                              }`}
                            >
                              <Phone className="w-4 h-4 text-maroon" />
                              <span>Call Showroom</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setCallbackOpen(true)}
                              className={`btn-interactive inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl border border-sand bg-ivory hover:bg-ivory-soft text-ink font-semibold text-sm cursor-pointer ${
                                waHref ? '' : 'sm:col-span-2'
                              }`}
                            >
                              <PhoneCall className="w-4 h-4 text-maroon" />
                              <span>Request a callback</span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Expandable Product Information */}
          <div className="divide-y divide-sand border-y border-sand">
            {product.description && (
              <details open className="group py-3.5">
                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-semibold text-ink">
                  <span>Description &amp; Atelier Notes</span>
                  <ChevronDown className="w-4 h-4 text-ink-muted transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <p className="pt-2.5 text-sm text-ink/90 leading-relaxed whitespace-pre-line">
                  {product.description}
                </p>
              </details>
            )}

            {(product.category || product.color || product.sku || sizeOptions.length > 0) && (
              <details open={!product.description} className="group py-3.5">
                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-semibold text-ink">
                  <span>Product Specifications</span>
                  <ChevronDown className="w-4 h-4 text-ink-muted transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <dl className="pt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  {product.category && (
                    <div>
                      <dt className="text-xs font-medium text-ink-muted">
                        Category
                      </dt>
                      <dd className="font-semibold text-ink mt-0.5">{product.category}</dd>
                    </div>
                  )}
                  {product.color && (
                    <div>
                      <dt className="text-xs font-medium text-ink-muted">
                        Shade / Color
                      </dt>
                      <dd className="font-semibold text-ink mt-0.5">{product.color}</dd>
                    </div>
                  )}
                  {product.sku && (
                    <div>
                      <dt className="text-xs font-medium text-ink-muted">
                        Style Code
                      </dt>
                      <dd className="font-mono text-xs font-semibold text-ink mt-1">{product.sku}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-xs font-medium text-ink-muted">
                      Availability
                    </dt>
                    <dd className="font-semibold text-ink mt-0.5">
                      {product.is_sold_out
                        ? 'Currently Sold Out'
                        : product.stock_quantity === 1
                          ? 'In Stock (Last Piece)'
                          : 'In Stock'}
                    </dd>
                  </div>
                </dl>
              </details>
            )}

            {sizeOptions.length > 0 && (
              <details className="group py-3.5">
                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-semibold text-ink">
                  <span>Fit &amp; Size Availability</span>
                  <ChevronDown className="w-4 h-4 text-ink-muted transition-transform duration-200 group-open:rotate-180" />
                </summary>
                <div className="pt-3 space-y-2.5 text-sm">
                  <div className="flex flex-wrap gap-1.5">
                    {sizeOptions.map((opt) => (
                      <span
                        key={opt.size}
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-xs font-semibold ${
                          opt.available
                            ? 'bg-ivory-soft border-sand text-ink'
                            : 'bg-ivory-soft/50 border-sand/60 text-ink-muted/60 line-through'
                        }`}
                      >
                        {opt.size}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSizeGuideOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-maroon hover:underline cursor-pointer"
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    <span>Open Size &amp; Fit Guide</span>
                  </button>
                </div>
              </details>
            )}

            <details className="group py-3.5">
              <summary className="flex items-center justify-between gap-3 cursor-pointer list-none text-sm font-semibold text-ink">
                <span>Care &amp; Showroom Policies</span>
                <ChevronDown className="w-4 h-4 text-ink-muted transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="pt-2.5 space-y-2 text-xs sm:text-sm text-ink-muted leading-relaxed">
                <p>
                  <strong className="text-ink">Garment Care:</strong> Dry clean only. Store in a breathable muslin garment bag away from direct moisture and perfume spray.
                </p>
                <p>
                  <strong className="text-ink">Showroom &amp; Dispatch:</strong> Available for trial, bespoke fitting, and pickup at {shopName}, {settings?.city || SHOP_CONFIG.city}. Online UPI orders are verified by our showroom team before dispatch.
                </p>
              </div>
            </details>
          </div>

          {/* Request a callback secondary link + Share */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {!product.is_sold_out && (
              <button
                type="button"
                onClick={() => setCallbackOpen(true)}
                className="btn-interactive inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-maroon hover:bg-maroon-light cursor-pointer"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Request a callback</span>
              </button>
            )}

            <div>
              <button
                type="button"
                onClick={handleShare}
                className="btn-interactive inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-ink-muted hover:text-maroon hover:bg-ivory-soft cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span className="text-emerald-800">Link copied to clipboard</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    <span>Share this look</span>
                  </>
                )}
              </button>
              {shareError && (
                <p role="status" className="text-xs font-semibold text-maroon mt-1 px-1">
                  {shareError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* You May Also Like */}
      <RecommendationRow
        title="You May Also Like"
        subtitle="More styles worth exploring."
        products={relatedProducts}
        showPrices={showPrices}
      />

      {/* Complete the Look */}
      <RecommendationRow
        title="Complete the Look"
        products={completeTheLook}
        showPrices={showPrices}
      />

      {/* Recently Viewed (hidden unless at least 2 valid visited items exist) */}
      <RecommendationRow
        title="Recently Viewed"
        products={recentlyViewed}
        showPrices={showPrices}
        minItems={2}
      />

      <LightboxModal
        open={lightboxOpen}
        photos={gallery}
        activeIndex={activePhotoIdx}
        onChangeIndex={setActivePhotoIdx}
        onClose={() => setLightboxOpen(false)}
        productName={product.name}
      />

      <SizeGuideModal
        open={sizeGuideOpen}
        onClose={() => setSizeGuideOpen(false)}
        categoryName={product.category || ''}
      />

      <CallbackModal
        open={callbackOpen}
        onClose={() => setCallbackOpen(false)}
        pieceSlug={product.slug}
        pieceName={product.name}
        intent={activeMode}
      />

      <BuyNowModal
        open={buyNowOpen}
        onClose={() => setBuyNowOpen(false)}
        product={product}
        selectedSize={selectedSize}
        unitPrice={buyUnitPrice}
        settings={settings}
        onOrderSuccess={() => {
          loadProduct({ forceRevalidate: true })
        }}
      />
    </div>
  )
}
