import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { Menu, X, Phone, MessageCircle, Instagram, MapPin, ExternalLink } from 'lucide-react'
import BrandLogo from '../ui/BrandLogo'
import RouteErrorBoundary from '../ui/RouteErrorBoundary'
import {
  SHOP_CONFIG,
  buildAddressMapsUrl,
  extractInstagramHandle,
  formatPhoneDisplay,
} from '../../config/shop'
import { MOCK_CATEGORIES } from '../../config/mockShowcase'
import { publicApi, buildWhatsAppHref, buildCallHref } from '../../lib/publicApi'
import { trackDirectionsClick, trackPhoneClick, trackWhatsAppClick } from '../../lib/analytics'
import { useAnimatedPresence, usePrefersReducedMotion } from '../../lib/motion'

const PublicSiteContext = createContext({
  settings: null,
  categories: [],
  loaded: false,
})

export function usePublicSite() {
  return useContext(PublicSiteContext)
}

export default function PublicLayout() {
  const [settings, setSettings] = useState(null)
  const [categories, setCategories] = useState([])
  const [pageBanners, setPageBanners] = useState(
    () => publicApi.getCachedPageBanners()?.data || []
  )
  const [loaded, setLoaded] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [navHidden, setNavHidden] = useState(false)
  const [suppressCssEnter, setSuppressCssEnter] = useState(false)

  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const reducedMotion = usePrefersReducedMotion()

  const menuBtnRef = useRef(null)
  const closeBtnRef = useRef(null)
  const drawerRef = useRef(null)
  const scrollMapRef = useRef(new Map())
  const lastScrollYRef = useRef(0)
  const prevPathnameRef = useRef(location.pathname)
  const usedViewTransitionRef = useRef(false)
  const isProductDetailPage = location.pathname.startsWith('/product/')

  const { shouldRender: drawerMounted, isVisible: drawerVisible } = useAnimatedPresence(
    drawerOpen,
    220
  )

  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname, location.search])

  // Sticky header compact threshold (~24px), product-page hide-on-scroll-down & per-history-entry scroll tracking
  useEffect(() => {
    let rafId = 0
    const syncScroll = () => {
      rafId = 0
      const y = window.scrollY || 0
      setScrolled(y > 24)
      scrollMapRef.current.set(location.key, y)

      if (isProductDetailPage && !drawerOpen) {
        if (y <= 40) {
          setNavHidden(false)
        } else if (y > lastScrollYRef.current + 8) {
          setNavHidden(true)
        } else if (y < lastScrollYRef.current - 8) {
          setNavHidden(false)
        }
      } else {
        setNavHidden(false)
      }
      lastScrollYRef.current = y
    }

    syncScroll()
    const onScroll = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(syncScroll)
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [location.key, isProductDetailPage, drawerOpen])

  // Scroll-to-top on pathname change only; never jump on query-param (?mode, ?search, etc.) changes
  useEffect(() => {
    setSuppressCssEnter(usedViewTransitionRef.current)
    const pathnameChanged = prevPathnameRef.current !== location.pathname
    prevPathnameRef.current = location.pathname

    if (navigationType === 'POP' && pathnameChanged) {
      const savedY = scrollMapRef.current.get(location.key) ?? 0
      window.scrollTo({ top: savedY, behavior: 'auto' })
      const raf = requestAnimationFrame(() => {
        window.scrollTo({ top: savedY, behavior: 'auto' })
      })
      return () => cancelAnimationFrame(raf)
    }

    if (!pathnameChanged) {
      return undefined
    }

    if (location.hash) {
      const targetId = decodeURIComponent(location.hash.slice(1))
      const el = document.getElementById(targetId)
      if (el) {
        el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' })
        return undefined
      }
    }

    window.scrollTo({ top: 0, behavior: 'auto' })
    setScrolled(false)
    setNavHidden(false)
    lastScrollYRef.current = 0
    return undefined
  }, [location.pathname, navigationType, reducedMotion])

  // Keyboard Escape + focus trapping + full background scroll lock inside full-screen mobile menu
  useEffect(() => {
    if (!drawerOpen) return
    const prevFocus = document.activeElement
    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    const focusFirst = requestAnimationFrame(() => {
      closeBtnRef.current?.focus()
    })

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setDrawerOpen(false)
        menuBtnRef.current?.focus()
        return
      }
      if (e.key === 'Tab') {
        const drawerNodes = drawerRef.current
          ? Array.from(drawerRef.current.querySelectorAll('a[href], button:not([disabled])'))
          : []
        if (drawerNodes.length === 0) return
        const first = drawerNodes[0]
        const last = drawerNodes[drawerNodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      cancelAnimationFrame(focusFirst)
      document.removeEventListener('keydown', handleKeyDown)
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
      if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
        prevFocus.focus()
      }
    }
  }, [drawerOpen])

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    publicApi
      .getPageBanners({ signal: controller.signal })
      .then((banners) => {
        if (active && Array.isArray(banners)) setPageBanners(banners)
      })
      .catch(() => {})

    Promise.all([
      publicApi.getSettings({ signal: controller.signal }).catch(() => null),
      publicApi.getCategories({ signal: controller.signal }).catch(() => []),
    ]).then(([s, cats]) => {
      if (!active) return
      if (s) setSettings(s)
      if (Array.isArray(cats) && cats.length > 0) {
        setCategories(cats)
      } else {
        setCategories(MOCK_CATEGORIES)
      }
      setLoaded(true)
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [])

  // Progressive View Transitions API enhancement for internal public navigation
  const handleRootClickCapture = (e) => {
    if (
      reducedMotion ||
      typeof document === 'undefined' ||
      typeof document.startViewTransition !== 'function'
    ) {
      return
    }
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return
    }
    const anchor = e.target?.closest?.('a[href]')
    if (!anchor) return
    if (anchor.target && anchor.target !== '_self') return
    if (anchor.hasAttribute('download')) return

    let url
    try {
      url = new URL(anchor.href, window.location.origin)
    } catch {
      return
    }
    if (url.origin !== window.location.origin) return
    if (url.pathname.startsWith('/admin')) return
    // Never trigger View Transitions for same-pathname query/hash changes
    if (url.pathname === location.pathname) return

    e.preventDefault()
    e.stopPropagation()
    if (drawerOpen) setDrawerOpen(false)

    const nextPath = `${url.pathname}${url.search}`
    scrollMapRef.current.set(location.key, window.scrollY || 0)
    usedViewTransitionRef.current = true
    try {
      const vt = document.startViewTransition(() => {
        flushSync(() => {
          navigate(`${nextPath}${url.hash}`)
        })
      })
      vt.finished.finally(() => {
        usedViewTransitionRef.current = false
      })
    } catch {
      usedViewTransitionRef.current = false
      navigate(`${nextPath}${url.hash}`)
    }
  }

  const shopName = settings?.shop_name || SHOP_CONFIG.name
  const city = settings?.city || SHOP_CONFIG.city
  const phone = settings?.phone || SHOP_CONFIG.phone
  const phoneDisplay = formatPhoneDisplay(phone) || SHOP_CONFIG.phoneDisplay
  const address = settings?.address || SHOP_CONFIG.address
  const instagramUrl = settings?.instagram_url || SHOP_CONFIG.instagramUrl
  const instagramHandle = extractInstagramHandle(instagramUrl, SHOP_CONFIG.instagram)
  const mapsUrl = settings?.maps_url || SHOP_CONFIG.mapsUrl || buildAddressMapsUrl(address)
  const waHref = buildWhatsAppHref(
    settings?.whatsapp_number || SHOP_CONFIG.whatsapp || phone,
    `Hello ${shopName}, I would like to enquire about your bridal, engagement, and reception couture collection.`
  )
  const callHref = buildCallHref(phone)
  const normalizedPath = (location.pathname || '/').replace(/\/+$/, '') || '/'
  const footerCategories = (categories.length > 0 ? categories : MOCK_CATEGORIES).slice(0, 6)

  const navLinks = [
    { label: 'Home', to: '/', isHome: true },
    { label: 'Collections', to: '/collections', isCollections: true },
    { label: 'New Arrivals', to: '/new-arrivals', isNewArrivals: true },
    { label: 'About Us', to: '/about' },
    { label: 'Reviews', to: '/reviews' },
    { label: 'Contact', to: '/contact' },
  ]

  const footerQuickLinks = [
    { label: 'Home', to: '/', isHome: true },
    { label: 'Collections', to: '/collections', isCollections: true },
    { label: 'New Arrivals', to: '/new-arrivals', isNewArrivals: true },
    { label: 'About Us', to: '/about' },
    { label: 'Contact', to: '/contact' },
    { label: 'Customer Reviews', to: '/reviews', matchPath: '/reviews' },
  ]

  const isNavLinkActive = (item) => {
    if (item.isHome) {
      return location.pathname === '/'
    }
    if (item.isNewArrivals) {
      return location.pathname === '/new-arrivals'
    }
    if (item.isCollections) {
      return (
        location.pathname === '/collections' ||
        location.pathname.startsWith('/collections/') ||
        location.pathname.startsWith('/product/')
      )
    }
    return location.pathname === (item.matchPath || item.to)
  }

  return (
    <PublicSiteContext.Provider value={{ settings, categories, pageBanners, loaded }}>
      <div
        onClickCapture={handleRootClickCapture}
        className="min-h-[100dvh] bg-ivory text-ink flex flex-col overflow-x-clip"
      >
        {/* Sticky Boutique Header: Logo, Navigation & WhatsApp CTA */}
        <header
          style={{ viewTransitionName: 'site-header' }}
          className={`public-header sticky top-0 inset-x-0 z-40 border-b pt-[env(safe-area-inset-top)] transition-transform duration-300 ease-out bg-ivory/95 backdrop-blur-md ${
            navHidden ? '-translate-y-full pointer-events-none' : 'translate-y-0'
          } ${
            scrolled
              ? 'border-sand shadow-[0_8px_24px_-16px_rgba(42,28,20,0.16)]'
              : 'border-sand/85 shadow-none'
          }`}
        >
          <div className="max-w-7xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 lg:px-8">
            <div className="public-header-inner flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
              {/* Zone 1: Official Horizontal Brand Logo */}
              <Link
                to="/"
                className="flex-shrink-0 inline-flex items-center min-w-0 min-h-[44px] py-1 group rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                <BrandLogo
                  size="header"
                  variant="horizontal"
                  name={shopName}
                  className="max-w-[132px] sm:max-w-[180px] lg:max-w-[195px] group-hover:opacity-90"
                />
                <span className="sr-only">
                  {shopName}
                  {city ? ` — ${city}` : ''}
                </span>
              </Link>

              {/* Zone 2: Center Editorial Navigation */}
              <nav
                aria-label="Main navigation"
                className="hidden lg:flex items-center justify-center lg:gap-5 xl:gap-7"
              >
                {navLinks.map((item) => {
                  const active = isNavLinkActive(item)
                  return (
                    <Link
                      key={item.label}
                      to={item.to}
                      aria-current={active ? 'page' : undefined}
                      className={`nav-link-underline inline-flex items-center min-h-[44px] px-1 py-2 text-[13.5px] xl:text-[14px] tracking-[0.015em] whitespace-nowrap transition-colors duration-300 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 ${
                        active
                          ? 'text-maroon font-semibold'
                          : 'text-ink/85 hover:text-maroon font-medium'
                      }`}
                    >
                      {item.label}
                    </Link>
                  )
                })}
              </nav>

              {/* Zone 3: WhatsApp CTA (Desktop & Mobile) + Menu Trigger (Mobile/Tablet) */}
              <div className="flex-shrink-0 flex items-center justify-end gap-2">
                {waHref ? (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackWhatsAppClick('header', location.pathname)}
                    aria-label="Enquire on WhatsApp"
                    className="btn-interactive inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 lg:px-5 py-2 min-h-[40px] lg:min-h-[44px] rounded-full bg-maroon hover:bg-maroon-hover text-ivory text-xs sm:text-[13px] font-semibold tracking-[0.02em] whitespace-nowrap shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
                  >
                    <MessageCircle className="w-4 h-4 text-gold-light flex-shrink-0" />
                    <span>WhatsApp</span>
                  </a>
                ) : (
                  <Link
                    to="/contact"
                    className="hidden lg:inline-flex items-center justify-center px-5 py-2 min-h-[44px] rounded-full bg-maroon hover:bg-maroon-hover text-ivory text-[13.5px] font-semibold tracking-[0.025em] whitespace-nowrap shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
                  >
                    Enquire
                  </Link>
                )}

                <button
                  ref={menuBtnRef}
                  type="button"
                  onClick={() => setDrawerOpen((prev) => !prev)}
                  aria-label={drawerOpen ? 'Close menu' : 'Open menu'}
                  aria-expanded={drawerOpen}
                  aria-controls="mobile-nav-drawer"
                  className="lg:hidden w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 text-ink bg-ivory-soft/75 border border-sand/85 hover:text-maroon hover:border-maroon/30 hover:bg-maroon-light/40"
                >
                  {drawerOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Full-Screen Luxury Boutique Mobile & Tablet Navigation Drawer */}
        {drawerMounted && (
          <div
            id="mobile-nav-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            className={`fixed inset-0 z-[60] lg:hidden h-[100dvh] w-full flex flex-col bg-ivory text-ink overflow-hidden ${
              reducedMotion
                ? ''
                : 'transition-[opacity,transform] duration-300 ease-[cubic-bezier(.22,.61,.36,1)]'
            } ${
              drawerVisible
                ? 'opacity-100 translate-y-0 pointer-events-auto'
                : 'opacity-0 -translate-y-2 pointer-events-none'
            }`}
          >
            {/* Compact Branded Drawer Header */}
            <div className="shrink-0 pt-[env(safe-area-inset-top)] border-b border-gold/25 bg-ivory">
              <div className="max-w-7xl mx-auto pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:px-6 h-16 flex items-center justify-between gap-3">
                <Link
                  to="/"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex items-center min-w-0 min-h-[44px] py-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <BrandLogo size="header" variant="horizontal" name={shopName} />
                  <span className="sr-only">
                    {shopName}
                    {city ? ` — ${city}` : ''}
                  </span>
                </Link>

                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false)
                    menuBtnRef.current?.focus()
                  }}
                  aria-label="Close navigation menu"
                  className="w-11 h-11 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full border border-gold/30 bg-ivory-soft text-maroon hover:bg-maroon-light/45 hover:border-gold/60 active:scale-95 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                >
                  <X className="w-[18px] h-[18px]" />
                </button>
              </div>
            </div>

            {/* Independently Scrollable Navigation Area */}
            <div
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:px-6 pt-5 pb-6"
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.24em] text-gold-dark mb-2 px-1">
                Navigation
              </p>
              <nav aria-label="Mobile navigation" className="divide-y divide-sand/55">
                {navLinks.map((item, idx) => {
                  const active = isNavLinkActive(item)
                  return (
                    <Link
                      key={item.label}
                      to={item.to}
                      onClick={() => setDrawerOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      style={
                        reducedMotion
                          ? undefined
                          : { transitionDelay: drawerVisible ? `${idx * 30}ms` : '0ms' }
                      }
                      className={`group flex items-center justify-between py-3.5 px-1 min-h-[50px] transition-[color,opacity,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded-md active:opacity-75 ${
                        drawerVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
                      }`}
                    >
                      <span className="inline-flex items-center gap-3 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`w-1.5 h-1.5 rounded-full shrink-0 transition-all duration-200 ${
                            active
                              ? 'bg-gold scale-100 opacity-100'
                              : 'bg-gold/50 scale-75 opacity-0 group-hover:opacity-100'
                          }`}
                        />
                        <span
                          className={`font-sans text-[15.5px] sm:text-base tracking-[0.01em] transition-colors duration-200 ${
                            active
                              ? 'text-maroon font-semibold'
                              : 'text-ink/85 font-medium group-hover:text-maroon'
                          }`}
                        >
                          {item.label}
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={`text-xs transition-transform duration-200 ${
                          active
                            ? 'text-gold-dark font-semibold'
                            : 'text-ink-muted/45 group-hover:text-gold-dark group-hover:translate-x-0.5'
                        }`}
                      >
                        ›
                      </span>
                    </Link>
                  )
                })}
              </nav>

              <div className="mt-5 pt-4 border-t border-gold/20 px-1 flex items-center justify-between text-[11px] text-ink-muted">
                <span className="font-display italic text-maroon/80 text-xs">
                  Curated Bridal &amp; Occasion Couture
                </span>
                {city && <span className="uppercase tracking-[0.14em] text-[10px]">{city}</span>}
              </div>
            </div>

            {/* Anchored Bottom Enquiry Section */}
            <div className="shrink-0 pl-[max(1.25rem,env(safe-area-inset-left))] pr-[max(1.25rem,env(safe-area-inset-right))] sm:px-6 pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] border-t border-gold/25 bg-ivory-soft/90 space-y-2.5">
              <Link
                to="/contact"
                onClick={() => setDrawerOpen(false)}
                className="w-full inline-flex items-center justify-center px-5 py-3 min-h-[46px] rounded-full bg-maroon hover:bg-maroon-hover active:scale-[0.99] text-ivory text-[13px] font-semibold uppercase tracking-[0.14em] transition-all duration-200 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
              >
                Enquire
              </Link>

              {(waHref || callHref) && (
                <div className="flex items-center gap-2.5">
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        trackWhatsAppClick('mobile_menu', location.pathname)
                        setDrawerOpen(false)
                      }}
                      className="btn-interactive flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-full bg-surface border border-sand hover:border-gold/60 text-ink text-xs font-semibold tracking-wide"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-maroon" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                  {callHref && (
                    <a
                      href={callHref}
                      onClick={() => {
                        trackPhoneClick('mobile_menu')
                        setDrawerOpen(false)
                      }}
                      className="btn-interactive flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-full border border-sand bg-surface hover:border-gold/60 text-ink text-xs font-semibold tracking-wide"
                    >
                      <Phone className="w-3.5 h-3.5 text-maroon" />
                      <span>Call Now</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Main Content */}
        <main
          id="main-content"
          tabIndex={-1}
          style={{ viewTransitionName: 'public-main' }}
          className="flex-1 focus:outline-none"
        >
          <div
            key={location.pathname}
            className={suppressCssEnter ? '' : 'public-page-enter'}
          >
            <RouteErrorBoundary>
              <Outlet context={{ settings, categories, loaded, setSettings, setCategories }} />
            </RouteErrorBoundary>
          </div>
        </main>

        {/* Footer */}
        <footer className="bg-maroon-deep text-ivory/90 border-t border-gold/30 mt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-14 grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-8">
            {/* Column 1 — Brand */}
            <div className="md:col-span-4 space-y-4">
              <div className="space-y-2">
                <BrandLogo size="footer" variant="horizontal-dark" name={shopName} />
                <h2 className="sr-only">{shopName}</h2>
                {city && (
                  <p className="text-[11px] uppercase tracking-[0.2em] text-gold-light">
                    {city}
                  </p>
                )}
              </div>
              <p className="text-sm text-ivory/80 max-w-sm leading-relaxed">
                {SHOP_CONFIG.shortDescription}
              </p>
              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 min-h-[44px] text-xs font-semibold text-gold-light hover:text-white transition-colors"
                >
                  <Instagram className="w-4 h-4" />
                  <span>{instagramHandle || 'Instagram'}</span>
                </a>
              )}
            </div>

            {/* Column 2 — Quick Links */}
            <div className="md:col-span-2">
              <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-gold-light mb-3">
                Quick Links
              </h3>
              <nav aria-label="Footer navigation">
                <ul className="space-y-0.5 text-sm">
                  {footerQuickLinks.map((item) => {
                    const active = isNavLinkActive(item)
                    return (
                      <li key={item.label}>
                        <Link
                          to={item.to}
                          aria-current={active ? 'page' : undefined}
                          className={`inline-flex items-center min-w-[44px] min-h-[40px] py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded ${
                            active
                              ? 'text-gold-light font-semibold underline underline-offset-4'
                              : 'text-ivory/80 hover:text-white'
                          }`}
                        >
                          {item.label}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            </div>

            {/* Column 3 — Shop by Category */}
            <div className="md:col-span-3">
              <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-gold-light mb-3">
                Shop by Category
              </h3>
              <nav aria-label="Shop by category">
                <ul className="space-y-0.5 text-sm">
                  {footerCategories.map((cat) => {
                    const to = `/collections/${encodeURIComponent(cat.slug)}`
                    const active = normalizedPath === to
                    return (
                      <li key={cat.slug}>
                        <Link
                          to={to}
                          aria-current={active ? 'page' : undefined}
                          className={`inline-flex items-center min-w-[44px] min-h-[38px] py-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded ${
                            active
                              ? 'text-gold-light font-semibold underline underline-offset-4'
                              : 'text-ivory/80 hover:text-white'
                          }`}
                        >
                          {cat.name}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </nav>
            </div>

            {/* Column 4 — Visit & Enquire */}
            <div className="md:col-span-3 space-y-2.5 text-sm">
              <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-gold-light mb-3">
                Visit &amp; Enquire
              </h3>
              <p className="text-xs text-ivory/70">
                Showroom visits &amp; personal styling enquiries.
              </p>
              {address && (
                <div className="flex items-start gap-2.5 text-ivory/85 pt-0.5">
                  <MapPin className="w-4 h-4 text-gold-light flex-shrink-0 mt-1" />
                  <div className="space-y-1">
                    <p className="leading-relaxed text-xs sm:text-sm">{address}</p>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => trackDirectionsClick('footer')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-gold-light hover:text-white transition-colors"
                      >
                        <span>View on Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              )}
              {callHref && phoneDisplay && (
                <div>
                  <a
                    href={callHref}
                    onClick={() => trackPhoneClick('footer')}
                    className="inline-flex items-center gap-2.5 min-h-[40px] text-ivory/90 hover:text-white font-medium transition-colors"
                  >
                    <Phone className="w-4 h-4 text-gold-light flex-shrink-0" />
                    <span>{phoneDisplay}</span>
                  </a>
                </div>
              )}
              {instagramUrl && (
                <div>
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2.5 min-h-[40px] text-gold-light hover:text-white font-medium transition-colors"
                  >
                    <Instagram className="w-4 h-4 flex-shrink-0" />
                    <span>{instagramHandle || 'Instagram'}</span>
                  </a>
                </div>
              )}
              {(callHref || waHref) && (
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  {callHref && (
                    <a
                      href={callHref}
                      onClick={() => trackPhoneClick('footer_cta')}
                      className="btn-interactive inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-gold-light/45 bg-maroon/70 hover:bg-maroon text-white text-xs sm:text-sm font-semibold"
                    >
                      <Phone className="w-4 h-4 text-gold-light" />
                      <span>Call Now</span>
                    </a>
                  )}
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => trackWhatsAppClick('footer_cta', location.pathname)}
                      className="btn-interactive inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-gold-light hover:bg-ivory text-ink text-xs sm:text-sm font-bold"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-white/10">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-1.5 text-xs text-ivory/65">
              <span>
                &copy; {new Date().getFullYear()} {shopName}. All rights reserved.
              </span>
              <span>{city}</span>
            </div>
          </div>
        </footer>
      </div>
    </PublicSiteContext.Provider>
  )
}
