import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, ArrowRight } from 'lucide-react'
import { buildSrcSet, imageUrl } from '../../lib/imageUrl'
import { resolveHeroLink } from '../../lib/publicApi'
import { usePrefersReducedMotion } from '../../lib/motion'
import { SHOP_CONFIG } from '../../config/shop'
import { MOCK_HERO } from '../../config/mockShowcase'

function HeroCta({ slide }) {
  const primaryHref = slide.cta_label ? resolveHeroLink(slide) : ''
  const secondaryLabel = slide.secondary_cta_label
  const secondaryHref = slide.secondary_link_value || ''

  if (!primaryHref && !secondaryHref) return null

  const primaryCls =
    'btn-interactive cta-arrow-group inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 min-h-[44px] rounded-full bg-brown hover:bg-brown-mid text-white font-bold text-xs sm:text-[13px] uppercase tracking-[0.1em] transition-colors duration-200 whitespace-nowrap shadow-xs'
  const secondaryCls =
    'btn-interactive inline-flex items-center justify-center px-5 sm:px-6 py-2.5 sm:py-3 min-h-[44px] rounded-full border border-tan hover:border-brown bg-white hover:bg-beige/40 text-ink font-semibold text-xs sm:text-[13px] uppercase tracking-[0.1em] transition-colors duration-200 whitespace-nowrap'

  const renderLink = (href, label, cls, withArrow = false) => {
    if (!href || !label) return null
    const content = (
      <>
        <span>{label}</span>
        {withArrow && <ArrowRight className="w-4 h-4 cta-arrow" />}
      </>
    )
    if (href.startsWith('http://') || href.startsWith('https://')) {
      return (
        <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
          {content}
        </a>
      )
    }
    return (
      <Link to={href} className={cls}>
        {content}
      </Link>
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {renderLink(primaryHref, slide.cta_label, primaryCls, true)}
      {renderLink(secondaryHref, secondaryLabel, secondaryCls, false)}
    </div>
  )
}

function EditorialAtelierComposition() {
  return (
    <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[360px] lg:max-w-[430px]">
      <div
        aria-hidden="true"
        className="absolute -inset-4 rounded-[2.5rem] bg-[radial-gradient(circle_at_50%_40%,rgba(160,124,84,0.18),transparent_68%)] pointer-events-none"
      />
      <div className="relative rounded-[2rem] border border-tan/50 bg-white p-5 sm:p-7 shadow-lg overflow-hidden">
        <svg
          viewBox="0 0 360 400"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="BJ Rental bespoke bridal couture architectural illustration"
          className="w-full h-auto"
        >
          <defs>
            <radialGradient id="bjHeroAura" cx="50%" cy="42%" r="52%">
              <stop offset="0%" stopColor="#E6D3B3" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FAF4EA" stopOpacity="0.45" />
            </radialGradient>
            <linearGradient id="bjGoldStroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#6B4A2F" />
              <stop offset="50%" stopColor="#A07C54" />
              <stop offset="100%" stopColor="#4A2E1F" />
            </linearGradient>
          </defs>

          <rect width="360" height="400" rx="20" fill="url(#bjHeroAura)" />

          {/* Outer ceremonial arch frame */}
          <path
            d="M 42 368 L 42 152 C 42 82 108 42 180 24 C 252 42 318 82 318 152 L 318 368"
            stroke="url(#bjGoldStroke)"
            strokeWidth="1.6"
            strokeOpacity="0.75"
          />
          <path
            d="M 60 368 L 60 158 C 60 98 116 62 180 46 C 244 62 300 98 300 158 L 300 368"
            stroke="#A07C54"
            strokeWidth="1"
            strokeOpacity="0.45"
          />

          {/* Crown filigree diamond ornament */}
          <polygon points="180,58 189,70 180,82 171,70" fill="#A07C54" fillOpacity="0.88" />
          <circle cx="180" cy="70" r="22" stroke="#A07C54" strokeOpacity="0.4" strokeDasharray="3 4" />

          {/* Centerpiece Bridal Lehenga & Drape Linework */}
          <g stroke="url(#bjGoldStroke)" strokeLinecap="round" strokeLinejoin="round">
            {/* Choli bodice */}
            <path d="M 148 116 L 180 132 L 212 116 L 220 148 L 180 162 L 140 148 Z" strokeWidth="1.8" fill="#E6D3B3" fillOpacity="0.65" />
            <path d="M 162 124 L 180 142 L 198 124" strokeWidth="1.2" opacity="0.85" />
            {/* Flowing bridal lehenga skirt with panel embroidery */}
            <path
              d="M 142 170 L 218 170 L 266 322 C 232 338 128 338 94 322 Z"
              strokeWidth="1.9"
              fill="#FAF4EA"
              fillOpacity="0.85"
            />
            <path d="M 156 172 L 126 326 M 180 172 L 180 332 M 204 172 L 234 326" strokeWidth="1.15" opacity="0.7" />
            <path d="M 106 300 C 148 314 212 314 254 300" strokeWidth="1.3" opacity="0.8" />
            {/* Sheer cascading dupatta arc */}
            <path
              d="M 140 132 C 102 152 84 210 78 286"
              strokeWidth="1.2"
              strokeDasharray="3 4"
              opacity="0.75"
            />
            <path
              d="M 220 132 C 258 152 276 210 282 286"
              strokeWidth="1.2"
              strokeDasharray="3 4"
              opacity="0.75"
            />
          </g>

          {/* Architectural base plinth */}
          <line x1="72" y1="368" x2="288" y2="368" stroke="#A07C54" strokeOpacity="0.75" strokeWidth="1.4" />
          <text
            x="180"
            y="356"
            textAnchor="middle"
            fill="#2B1D14"
            fontFamily="Cinzel, Georgia, serif"
            fontSize="11"
            letterSpacing="4"
          >
            WEAR YOUR DREAM
          </text>
        </svg>

        <div className="mt-4 pt-3 border-t border-tan/30 flex flex-wrap items-center justify-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-brown-mid">
          {MOCK_HERO.highlights.map((tag) => (
            <span
              key={tag}
              className="px-2.5 py-1 rounded-full bg-cream border border-tan/40 text-ink"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function HeroCarousel({ slides = [], settings = null, waHref = '' }) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [isInteractionPaused, setIsInteractionPaused] = useState(false)
  const [introDone, setIntroDone] = useState(() =>
    typeof document === 'undefined'
      ? true
      : document.documentElement.classList.contains('intro-done')
  )
  const reducedMotion = usePrefersReducedMotion()
  const [brokenSlides, setBrokenSlides] = useState({})
  const touchStartX = useRef(null)
  const interactionTimerRef = useRef(null)

  useEffect(() => {
    if (introDone) return undefined
    const onDone = () => setIntroDone(true)
    window.addEventListener('bj-splash:intro-done', onDone)
    return () => window.removeEventListener('bj-splash:intro-done', onDone)
  }, [introDone])

  useEffect(() => {
    return () => {
      if (interactionTimerRef.current) {
        clearTimeout(interactionTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0)
    }
  }, [slides.length, activeIndex])

  const pauseBrieflyOnInteraction = useCallback(() => {
    setIsInteractionPaused(true)
    if (interactionTimerRef.current) {
      clearTimeout(interactionTimerRef.current)
    }
    interactionTimerRef.current = setTimeout(() => {
      setIsInteractionPaused(false)
      interactionTimerRef.current = null
    }, 10000)
  }, [])

  const goNext = useCallback(
    (manual = false) => {
      if (slides.length <= 1) return
      if (manual) pauseBrieflyOnInteraction()
      setActiveIndex((prev) => (prev + 1) % slides.length)
    },
    [slides.length, pauseBrieflyOnInteraction]
  )

  const goPrev = useCallback(
    (manual = false) => {
      if (slides.length <= 1) return
      if (manual) pauseBrieflyOnInteraction()
      setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length)
    },
    [slides.length, pauseBrieflyOnInteraction]
  )

  const goToSlide = useCallback(
    (idx) => {
      pauseBrieflyOnInteraction()
      setActiveIndex(idx)
    },
    [pauseBrieflyOnInteraction]
  )

  useEffect(() => {
    if (!introDone || slides.length <= 1 || isPaused || isInteractionPaused || reducedMotion) {
      return undefined
    }
    const id = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length)
    }, 6000)
    return () => clearInterval(id)
  }, [introDone, slides.length, isPaused, isInteractionPaused, reducedMotion])

  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const fallbackHeadline =
    settings?.hero_fallback_headline?.trim() || MOCK_HERO.headline
  const fallbackSubtext =
    settings?.hero_fallback_subtext?.trim() || MOCK_HERO.subline

  const markSlideBroken = useCallback((key) => {
    setBrokenSlides((prev) => (prev[key] ? prev : { ...prev, [key]: true }))
  }, [])

  if (!slides || slides.length === 0) {
    return (
      <section
        aria-label="Showcase banner"
        className="relative bg-gradient-to-br from-cream via-cream to-beige text-ink overflow-hidden border-b border-tan/40"
      >
        <div
          aria-hidden="true"
          className="hero-fallback-glow absolute -inset-12 bg-[radial-gradient(circle_at_72%_38%,rgba(255,255,255,0.65),transparent_55%),radial-gradient(circle_at_24%_82%,rgba(160,124,84,0.14),transparent_50%)] pointer-events-none"
        />
        <div aria-hidden="true" className="absolute inset-0 heritage-pattern pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Editorial Copy & Two Primary Actions (always visible at full opacity) */}
            <div className="lg:col-span-7 space-y-5 text-center lg:text-left">
              <div className="inline-flex items-center gap-2.5 text-[11px] sm:text-xs font-brand font-bold uppercase tracking-[0.24em] text-brown-mid">
                <span className="h-px w-6 bg-tan/70" aria-hidden="true" />
                <span>{shopName}</span>
                <span className="h-px w-6 bg-tan/70" aria-hidden="true" />
              </div>

              <h1 className="font-display text-[clamp(2.25rem,7vw,4.25rem)] font-bold text-ink leading-[1.06] tracking-tight">
                {fallbackHeadline}
              </h1>

              <p className="text-sm sm:text-base lg:text-lg text-brown-mid leading-relaxed max-w-xl mx-auto lg:mx-0">
                {fallbackSubtext}
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center lg:justify-start gap-3 pt-1">
                <Link
                  to={MOCK_HERO.primaryCtaTo}
                  className="btn-interactive cta-arrow-group inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full bg-brown hover:bg-brown-mid text-white font-semibold text-sm shadow-sm w-full sm:w-auto"
                >
                  <span>{MOCK_HERO.primaryCtaLabel}</span>
                  <ArrowRight className="w-4 h-4 cta-arrow" />
                </Link>
                {waHref ? (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-interactive inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full border border-tan bg-white hover:bg-beige/40 text-ink font-semibold text-sm w-full sm:w-auto"
                  >
                    <MessageCircle className="w-4 h-4 text-brown" />
                    <span>{MOCK_HERO.secondaryCtaLabel}</span>
                  </a>
                ) : (
                  <Link
                    to="/contact"
                    className="btn-interactive inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-full border border-tan bg-white hover:bg-beige/40 text-ink font-semibold text-sm w-full sm:w-auto"
                  >
                    <MessageCircle className="w-4 h-4 text-brown" />
                    <span>{MOCK_HERO.secondaryCtaLabel}</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Rich Vector Couture Visual Composition */}
            <div className="lg:col-span-5">
              <EditorialAtelierComposition />
            </div>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured showcase highlights"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
      onTouchStart={(e) => {
        setIsPaused(true)
        touchStartX.current = e.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        setIsPaused(false)
        const endX = e.changedTouches[0]?.clientX
        if (touchStartX.current !== null && endX !== undefined) {
          const delta = endX - touchStartX.current
          if (delta > 50) goPrev(true)
          else if (delta < -50) goNext(true)
        }
        touchStartX.current = null
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') goPrev(true)
        else if (e.key === 'ArrowRight') goNext(true)
      }}
      tabIndex={0}
      className="hero-fullscreen relative w-full bg-gradient-to-br from-cream via-cream to-beige overflow-hidden border-b border-tan/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-tan focus-visible:ring-inset"
    >
      {slides.map((slide, idx) => {
        const isCurrent = idx === activeIndex
        const isFirst = idx === 0
        const desktopRaw = slide.image_url || slide.image_key
        const desktopUrl = imageUrl(desktopRaw, 1920)
        const desktopSrcSet = buildSrcSet(desktopRaw, [768, 1280, 1920])
        const mobileRaw = slide.mobile_image_url || slide.mobile_image_key
        const mobileUrl = mobileRaw ? imageUrl(mobileRaw, 1080) : undefined
        const mobileSrcSet = mobileRaw
          ? buildSrcSet(mobileRaw, [480, 768, 1080]) || mobileUrl
          : undefined

        const mobileObjPos = mobileSrcSet
          ? slide.mobile_object_position || '50% 16%'
          : slide.mobile_object_position || slide.object_position || '80% 15%'

        return (
          <div
            key={slide.id}
            aria-hidden={!isCurrent}
            className={`absolute inset-0 ${
              isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            } ${
              reducedMotion
                ? ''
                : 'transition-opacity duration-500 ease-[cubic-bezier(.22,.61,.36,1)]'
            }`}
          >
            <div className="relative w-full h-full overflow-hidden bg-gradient-to-br from-cream via-cream to-beige">
              {brokenSlides[slide.id ?? idx] ? (
                <div aria-hidden="true" className="w-full h-full heritage-pattern bg-gradient-to-br from-cream via-cream to-beige" />
              ) : (
                <picture className="block w-full h-full">
                  {mobileSrcSet && (
                    <source
                      media="(max-width: 767px)"
                      srcSet={mobileSrcSet}
                      sizes="100vw"
                    />
                  )}
                  <img
                    src={slide.fallback_url || desktopUrl}
                    srcSet={desktopSrcSet}
                    sizes="100vw"
                    width={slide.width || 1920}
                    height={slide.height || 1080}
                    alt={slide.alt || slide.headline}
                    loading={isFirst ? 'eager' : 'lazy'}
                    decoding={isFirst ? 'sync' : 'async'}
                    fetchPriority={isFirst ? 'high' : 'low'}
                    onError={() => markSlideBroken(slide.id ?? idx)}
                    style={{
                      '--hero-pos-mobile': mobileObjPos,
                      '--hero-pos-desktop': slide.object_position || '85% 15%',
                    }}
                    className="hero-slide-img w-full h-full"
                  />
                </picture>
              )}

              <div
                aria-hidden="true"
                className="md:hidden absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-[#FAF4EA] via-[#FAF4EA]/85 to-transparent pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="hidden md:block absolute inset-y-0 left-0 w-[60%] lg:w-[55%] bg-gradient-to-r from-[#FAF4EA]/95 via-[#FAF4EA]/80 to-transparent pointer-events-none"
              />
            </div>

            <div className="absolute inset-x-0 bottom-0 lg:inset-y-0 lg:flex lg:items-center z-10 pointer-events-none">
              <div className="hero-copy-pad max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8">
                <div
                  className={`max-w-[340px] sm:max-w-[460px] md:max-w-[470px] text-ink ${
                    isCurrent ? 'pointer-events-auto' : 'pointer-events-none'
                  }`}
                >
                  {(slide.eyebrow || shopName) && (
                    <p className="text-[10.5px] sm:text-xs font-brand font-semibold uppercase tracking-[0.2em] sm:tracking-[0.24em] text-brown-mid">
                      {slide.eyebrow || shopName}
                    </p>
                  )}
                  {isFirst ? (
                    <h1 className="mt-1 sm:mt-3 font-display text-[clamp(1.5rem,6vw,2.2rem)] md:text-[clamp(2.5rem,4.5vw,4.15rem)] font-bold leading-[1.08] tracking-[-0.015em] text-ink max-w-[18ch] md:max-w-[14ch]">
                      {slide.headline}
                    </h1>
                  ) : (
                    <h2 className="mt-1 sm:mt-3 font-display text-[clamp(1.5rem,6vw,2.2rem)] md:text-[clamp(2.5rem,4.5vw,4.15rem)] font-bold leading-[1.08] tracking-[-0.015em] text-ink max-w-[18ch] md:max-w-[14ch]">
                      {slide.headline}
                    </h2>
                  )}
                  {slide.subheadline && (
                    <p className="hero-subheadline-landscape mt-1.5 sm:mt-4 text-[clamp(0.84rem,3.2vw,0.95rem)] md:text-[clamp(1rem,1.5vw,1.15rem)] text-brown-mid max-w-[36ch] md:max-w-[470px] leading-[1.45]">
                      {slide.subheadline}
                    </p>
                  )}
                  {(slide.cta_label || slide.secondary_cta_label) && (
                    <div className="mt-3 sm:mt-6">
                      <HeroCta slide={slide} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })}

      {slides.length > 1 && (
        <div
          className="absolute bottom-2.5 inset-x-0 md:inset-x-auto md:bottom-5 md:right-6 z-30 flex justify-center items-center gap-1 pointer-events-auto"
          role="tablist"
          aria-label="Slide pagination"
        >
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIndex}
              aria-label={`Go to slide ${idx + 1}`}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                goToSlide(idx)
              }}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              className="min-w-[26px] sm:min-w-[34px] py-1.5 px-1 inline-flex items-center justify-center cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tan"
            >
              <span
                aria-hidden="true"
                className={`h-1.5 sm:h-2 rounded-full transition-[width,background-color,transform] duration-[350ms] ease-[cubic-bezier(.22,.61,.36,1)] ${
                  idx === activeIndex
                    ? 'w-6 sm:w-7 bg-brown shadow-sm'
                    : 'w-1.5 sm:w-2 bg-tan/60 hover:bg-brown-mid hover:scale-110'
                }`}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
